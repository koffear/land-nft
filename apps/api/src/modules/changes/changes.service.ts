import { certHash, landKey, newSalt, recordHash } from '@land/chain';
import {
  CHANGE_KINDS,
  type ChangeKind,
  type ChangePayload,
  DomainError,
  type Holding,
  changePayloadSchema,
} from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { type Address, type Hex, bytesToHex, zeroAddress } from 'viem';
import type { TxRequest } from '@land/chain';
import { ChainService } from '../../core/chain.service.js';
import { certificateRecord, parcelRecord, termEndSeconds, toBytes } from '../../core/records.js';
import type { Principal } from '../../core/request.js';
import { VaultService } from '../../core/vault.service.js';
import { WalletDirectory } from '../../core/wallet-directory.js';
import { LAND_INFORMATION_SYSTEM, type LandInformationSystem } from '../../gateways/ports.js';
import { DocumentsService } from '../documents/documents.service.js';
import { ChangesRepository } from './changes.repository.js';

type Change = NonNullable<Awaited<ReturnType<ChangesRepository['byId']>>>;

export interface ChangeInput {
  kind: ChangeKind;
  landCode?: string | undefined;
  parcelId?: string | undefined;
  toPartyId?: string | undefined;
  payload?: ChangePayload | undefined;
  legalBasisDocId: string;
}

@Injectable()
export class ChangesService {
  constructor(
    @Inject(ChangesRepository) private readonly repository: ChangesRepository,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(WalletDirectory) private readonly wallets: WalletDirectory,
    @Inject(VaultService) private readonly vault: VaultService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(LAND_INFORMATION_SYSTEM) private readonly lis: LandInformationSystem,
  ) {}

  list(status: string | undefined) {
    return this.repository.list(status);
  }

  async create(principal: Principal, input: ChangeInput): Promise<{ id: string }> {
    const basis = await this.documents.evidence(principal, input.legalBasisDocId);
    if (input.kind === 'MINT') return this.createMint(principal, input.landCode, basis.id);
    if (!input.parcelId) throw new DomainError('INVALID_INPUT', 'Cần chọn thửa đất');
    const holding = input.payload?.holding;
    if (input.kind === 'TRANSFER_NON_SALE' && !holding)
      throw new DomainError('INVALID_INPUT', 'Cần nêu người sử dụng đất mới');
    const representative = holding?.holders.find((holder) => holder.representative)?.partyId;
    return this.repository.create({
      kind: input.kind,
      parcel_id: input.parcelId,
      to_party_id: representative ?? input.toPartyId ?? null,
      payload: JSON.stringify(input.payload ?? {}),
      legal_basis_doc: basis.id,
      proposer_id: principal.userId,
    });
  }

  /** A first record is copied from LIS; every holder must already be a verified person here. */
  private async createMint(principal: Principal, landCode: string | undefined, basisDoc: string) {
    if (!landCode) throw new DomainError('INVALID_INPUT', 'Cần mã thửa đất');
    if (await this.repository.activeParcelByCode(landCode))
      throw new DomainError('CONFLICT', 'Thửa đất này đã có hồ sơ');
    const lis = await this.lis.parcel(landCode);
    const fingerprints = lis.holding.holderIdNumbers.map((idNumber) =>
      this.vault.fingerprint(idNumber),
    );
    const parties = await this.repository.partiesByFingerprint(fingerprints);
    const holders = fingerprints.map((fingerprint) =>
      parties.find((party) => party.id_number_hmac.equals(fingerprint)),
    );
    if (holders.some((party) => party === undefined)) {
      throw new DomainError('NOT_ELIGIBLE', 'Có người sử dụng đất chưa định danh trên hệ thống', {
        rule: 'HOLDERS_IDENTIFIED',
      });
    }
    const holding: Holding = {
      form: lis.holding.form,
      holders: holders.flatMap((party, index) =>
        party ? [{ partyId: party.id, representative: index === 0 }] : [],
      ),
    };
    const { organizationId } = await this.wallets.staff(principal, 'LAND_OFFICER');
    const salt = newSalt();
    return this.repository.createMint(
      {
        land_code: lis.landCode,
        province_code: lis.provinceCode,
        commune_code: lis.communeCode,
        map_sheet_no: lis.mapSheetNo,
        parcel_no: lis.parcelNo,
        area_m2: lis.areaM2,
        land_use_code: lis.landUseCode,
        term_end: lis.termEnd,
        record_salt: toBytes(newSalt()),
      },
      {
        serial_enc: this.vault.sealText(lis.certificate.serial),
        serial_hmac: this.vault.fingerprint(lis.certificate.serial),
        registry_no: lis.certificate.registryNo,
        issued_on: lis.certificate.issuedOn,
        issued_by: organizationId,
        cert_hash: toBytes(certHash(salt, certificateRecord(lis.landCode, lis.certificate))),
        salt: toBytes(salt),
      },
      {
        kind: 'MINT',
        to_party_id: holding.holders[0]?.partyId ?? null,
        payload: JSON.stringify({ holding }),
        legal_basis_doc: basisDoc,
        proposer_id: principal.userId,
      },
    );
  }

  /** Co-holders on chain are everyone in the holding except the representative, who owns the record. */
  private async coHolders(change: Change, payload: ChangePayload): Promise<Hex[]> {
    const holders =
      payload.holding?.holders.map((holder) => ({
        party_id: holder.partyId,
        is_representative: holder.representative,
      })) ?? (change.parcelId ? await this.repository.currentHolders(change.parcelId) : []);
    const others = holders
      .filter((holder) => !holder.is_representative)
      .map((holder) => holder.party_id);
    const refs = await this.repository.identityRefs(others);
    return others.map((partyId) =>
      bytesToHex(refs.find((ref) => ref.id === partyId)?.identity_ref ?? Buffer.alloc(0)),
    );
  }

  async submitTx(principal: Principal, id: string): Promise<{ txRequest: TxRequest }> {
    const change = await this.repository.byId(id);
    if (!change) throw new DomainError('NOT_FOUND', 'Không có hồ sơ này');
    if (change.proposer_id !== principal.userId)
      throw new DomainError('FORBIDDEN', 'Chỉ người lập hồ sơ được trình');
    if (
      change.status !== 'DRAFT' &&
      !(change.status === 'SUBMITTED' && change.onchain_proposal_id === null)
    ) {
      throw new DomainError('INVALID_STATE', 'Hồ sơ đã được trình lên chuỗi');
    }
    if (
      !change.parcelId ||
      !change.land_code ||
      !change.record_salt ||
      !change.area_m2 ||
      !change.land_use_code
    ) {
      throw new DomainError('INVALID_STATE', 'Hồ sơ không gắn thửa đất');
    }
    if (change.kind !== 'MINT' && change.token_id === null)
      throw new DomainError('INVALID_STATE', 'Thửa đất chưa có bản ghi trên chuỗi');
    const payload = changePayloadSchema.parse(change.payload);
    const certificate = await this.repository.currentCertHash(change.parcelId);
    if (!certificate)
      throw new DomainError('INVALID_STATE', 'Thửa đất chưa có Giấy chứng nhận hiện hành');
    const to: Address = change.to_party_id
      ? ((await this.wallets.ofParty(change.to_party_id)) ?? zeroAddress)
      : zeroAddress;
    const { wallet } = await this.wallets.staff(principal, 'LAND_OFFICER');
    await this.chain.requireRole('LandRegistry', 'OFFICER_ROLE', wallet);
    const txRequest = await this.chain.prepare(
      'LandRegistry',
      'propose',
      [
        {
          kind: CHANGE_KINDS.indexOf(change.kind),
          tokenId: BigInt(change.token_id ?? 0),
          to,
          landKey: landKey(change.land_code),
          certHash: bytesToHex(certificate.cert_hash),
          recordHash: recordHash(
            bytesToHex(change.record_salt),
            parcelRecord({
              ...change,
              land_code: change.land_code,
              area_m2: change.area_m2,
              land_use_code: change.land_use_code,
            }),
          ),
          termEnd: termEndSeconds(change.term_end),
          coHolders: await this.coHolders(change, payload),
          legalBasisHash: bytesToHex(change.basisHash),
        },
      ],
      wallet,
    );
    await this.repository.markSubmitted(id);
    return { txRequest };
  }

  /** The approver is never the proposer (rule 7): checked here, in change_requests and in LandRegistry. */
  async decisionTx(
    principal: Principal,
    id: string,
    body: { decision: 'APPROVE' | 'REJECT'; reasonDocId?: string | undefined },
  ) {
    const change = await this.repository.byId(id);
    if (!change) throw new DomainError('NOT_FOUND', 'Không có hồ sơ này');
    if (change.proposer_id === principal.userId)
      throw new DomainError('SAME_PERSON', 'Người lập hồ sơ không được tự duyệt');
    if (change.status !== 'SUBMITTED' || change.onchain_proposal_id === null)
      throw new DomainError('INVALID_STATE', 'Hồ sơ chưa được trình lên chuỗi');
    const { wallet } = await this.wallets.staff(principal, 'LAND_APPROVER');
    await this.chain.requireRole('LandRegistry', 'APPROVER_ROLE', wallet);
    const proposalId = BigInt(change.onchain_proposal_id);
    if (body.decision === 'APPROVE')
      return {
        txRequest: await this.chain.prepare('LandRegistry', 'approveChange', [proposalId], wallet),
      };
    if (!body.reasonDocId) throw new DomainError('INVALID_INPUT', 'Từ chối phải kèm văn bản lý do');
    const reason = await this.documents.evidence(principal, body.reasonDocId);
    return {
      txRequest: await this.chain.prepare(
        'LandRegistry',
        'reject',
        [proposalId, reason.hash],
        wallet,
      ),
    };
  }
}
