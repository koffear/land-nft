import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { TxRequest } from '@land/chain';
import { ChainService } from '../../core/chain.service.js';
import type { Principal } from '../../core/request.js';
import { WalletDirectory } from '../../core/wallet-directory.js';
import { DealsService } from '../deals/deals.service.js';
import { DocumentsService } from '../documents/documents.service.js';
import { NotarizationRepository } from './notarization.repository.js';

const CANCELLABLE = new Set(['NOTARIZED', 'TAX_NOTICED', 'TAX_PAID']);

@Injectable()
export class NotarizationService {
  constructor(
    @Inject(NotarizationRepository) private readonly repository: NotarizationRepository,
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(WalletDirectory) private readonly wallets: WalletDirectory,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  private async context(principal: Principal, dealId: string, documentId: string) {
    const deal = await this.deals.require(principal, dealId);
    if (deal.onchain_deal_id === null)
      throw new DomainError('INVALID_STATE', 'Giao dịch chưa có trên hệ thống ký quỹ');
    const signer = await this.wallets.staff(principal, 'NOTARY');
    await this.chain.requireRole('LandEscrow', 'NOTARY_ROLE', signer.wallet);
    return {
      deal,
      onchainId: BigInt(deal.onchain_deal_id),
      signer,
      document: await this.documents.evidence(principal, documentId),
    };
  }

  async notarize(
    principal: Principal,
    dealId: string,
    body: { notarialNo: string; form: 'PAPER' | 'E_DIRECT' | 'E_ONLINE'; documentId: string },
  ): Promise<{ txRequest: TxRequest }> {
    const { deal, onchainId, signer, document } = await this.context(
      principal,
      dealId,
      body.documentId,
    );
    if (deal.state !== 'FUNDED')
      throw new DomainError('INVALID_STATE', 'Chỉ công chứng khi bên mua đã nộp đủ tiền');
    const txRequest = await this.chain.prepare(
      'LandEscrow',
      'attestNotarized',
      [onchainId, document.hash],
      signer.wallet,
    );
    await this.save(
      principal,
      dealId,
      signer.organizationId,
      'TRANSFER_CONTRACT',
      body.notarialNo,
      body.form,
      document.id,
    );
    return { txRequest };
  }

  async cancel(
    principal: Principal,
    dealId: string,
    body: { notarialNo: string; documentId: string; sellerShare: string },
  ): Promise<{ txRequest: TxRequest }> {
    const { deal, onchainId, signer, document } = await this.context(
      principal,
      dealId,
      body.documentId,
    );
    if (!CANCELLABLE.has(deal.state))
      throw new DomainError(
        'INVALID_STATE',
        'Chỉ hủy được hợp đồng đã công chứng và chưa trình đăng ký',
      );
    const txRequest = await this.chain.prepare(
      'LandEscrow',
      'attestContractCancelled',
      [onchainId, BigInt(body.sellerShare), document.hash],
      signer.wallet,
    );
    await this.save(
      principal,
      dealId,
      signer.organizationId,
      'CANCELLATION',
      body.notarialNo,
      'PAPER',
      document.id,
    );
    return { txRequest };
  }

  private async save(
    principal: Principal,
    dealId: string,
    organizationId: string,
    kind: 'TRANSFER_CONTRACT' | 'CANCELLATION',
    notarialNo: string,
    form: 'PAPER' | 'E_DIRECT' | 'E_ONLINE',
    documentId: string,
  ) {
    const saved = await this.repository.upsert({
      dealId,
      organizationId,
      userId: principal.userId,
      kind,
      notarialNo,
      form,
      documentId,
    });
    if (!saved) throw new DomainError('CONFLICT', 'Giao dịch đã có văn bản công chứng khác');
  }
}
