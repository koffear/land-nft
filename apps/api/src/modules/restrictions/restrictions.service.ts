import { DomainError, RESTRICTION_FLAGS, type RestrictionKind } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { TxRequest } from '@land/chain';
import { ChainService } from '../../core/chain.service.js';
import type { Principal } from '../../core/request.js';
import { WalletDirectory } from '../../core/wallet-directory.js';
import { DocumentsService } from '../documents/documents.service.js';
import { RestrictionsRepository } from './restrictions.repository.js';

const UNIQUE_VIOLATION = '23505';
const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === UNIQUE_VIOLATION;

@Injectable()
export class RestrictionsService {
  constructor(
    @Inject(RestrictionsRepository) private readonly repository: RestrictionsRepository,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(WalletDirectory) private readonly wallets: WalletDirectory,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  private async enforcer(principal: Principal) {
    const signer = await this.wallets.staff(principal, 'ENFORCER');
    await this.chain.requireRole('LandRegistry', 'RESTRICTION_ROLE', signer.wallet);
    return signer;
  }

  private async tokenOf(parcelId: string): Promise<bigint> {
    const parcel = await this.repository.parcelToken(parcelId);
    if (!parcel) throw new DomainError('NOT_FOUND', 'Không có thửa đất này');
    if (parcel.token_id === null)
      throw new DomainError('INVALID_STATE', 'Thửa đất chưa có bản ghi trên chuỗi');
    return BigInt(parcel.token_id);
  }

  private async record(values: Parameters<RestrictionsRepository['insert']>[0]): Promise<string> {
    try {
      return await this.repository.insert(values);
    } catch (error) {
      if (isUniqueViolation(error))
        throw new DomainError('CONFLICT', 'Thửa đất đã có hạn chế loại này đang mở');
      throw error;
    }
  }

  async impose(
    principal: Principal,
    parcelId: string,
    body: { kind: Exclude<RestrictionKind, 'MORTGAGE'>; basisNo: string; basisDocId: string },
  ) {
    const tokenId = await this.tokenOf(parcelId);
    const { wallet, organizationId } = await this.enforcer(principal);
    const basis = await this.documents.evidence(principal, body.basisDocId);
    const txRequest = await this.chain.prepare(
      'LandRegistry',
      'setRestriction',
      [tokenId, RESTRICTION_FLAGS[body.kind], true, basis.hash],
      wallet,
    );
    const id = await this.record({
      parcel_id: parcelId,
      kind: body.kind,
      basis_no: body.basisNo,
      basis_doc: basis.id,
      issued_by: organizationId,
      imposed_at: new Date(),
      imposed_by: principal.userId,
    });
    return { id, txRequest };
  }

  async lift(
    principal: Principal,
    id: string,
    liftDocId: string,
  ): Promise<{ txRequest: TxRequest }> {
    const restriction = await this.repository.open(id);
    if (!restriction || restriction.token_id === null)
      throw new DomainError('NOT_FOUND', 'Không có hạn chế đang mở này');
    if (restriction.kind === 'MORTGAGE')
      throw new DomainError('INVALID_INPUT', 'Thế chấp được xóa qua chức năng giải chấp');
    const { wallet } = await this.enforcer(principal);
    const basis = await this.documents.evidence(principal, liftDocId);
    const txRequest = await this.chain.prepare(
      'LandRegistry',
      'setRestriction',
      [BigInt(restriction.token_id), RESTRICTION_FLAGS[restriction.kind], false, basis.hash],
      wallet,
    );
    await this.repository.requestLift(id, basis.id, principal.userId);
    return { txRequest };
  }

  /** Registered by the authority at the bank's request; the bank's wallet becomes the mortgagee on chain. */
  async registerMortgage(
    principal: Principal,
    parcelId: string,
    body: { lenderOrgId: string; securedAmount: string; basisNo: string; basisDocId: string },
  ) {
    const tokenId = await this.tokenOf(parcelId);
    const lender = await this.wallets.ofOrganization(body.lenderOrgId);
    if (!lender) throw new DomainError('WALLET_NOT_BOUND', 'Ngân hàng nhận thế chấp chưa gắn ví');
    const { wallet, organizationId } = await this.enforcer(principal);
    const basis = await this.documents.evidence(principal, body.basisDocId);
    const txRequest = await this.chain.prepare(
      'LandRegistry',
      'registerMortgage',
      [tokenId, lender, basis.hash],
      wallet,
    );
    const id = await this.record({
      parcel_id: parcelId,
      kind: 'MORTGAGE',
      mortgagee_org_id: body.lenderOrgId,
      secured_amount: body.securedAmount,
      basis_no: body.basisNo,
      basis_doc: basis.id,
      issued_by: organizationId,
      imposed_at: new Date(),
      imposed_by: principal.userId,
    });
    return { id, txRequest };
  }

  async releaseMortgage(
    principal: Principal,
    id: string,
    liftDocId: string,
  ): Promise<{ txRequest: TxRequest }> {
    const restriction = await this.repository.open(id);
    if (restriction?.kind !== 'MORTGAGE' || restriction.token_id === null)
      throw new DomainError('NOT_FOUND', 'Không có thế chấp đang mở này');
    const { wallet } = await this.enforcer(principal);
    const basis = await this.documents.evidence(principal, liftDocId);
    const txRequest = await this.chain.prepare(
      'LandRegistry',
      'releaseMortgage',
      [BigInt(restriction.token_id), basis.hash],
      wallet,
    );
    await this.repository.requestLift(id, basis.id, principal.userId);
    return { txRequest };
  }
}
