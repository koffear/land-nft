import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { ChainService } from '../../core/chain.service.js';
import type { Principal } from '../../core/request.js';
import { WalletDirectory } from '../../core/wallet-directory.js';
import { DealsRepository } from '../deals/deals.repository.js';
import { DealsService } from '../deals/deals.service.js';
import { DocumentsService } from '../documents/documents.service.js';
import { DisputesRepository } from './disputes.repository.js';

@Injectable()
export class DisputesService {
  constructor(
    @Inject(DisputesRepository) private readonly repository: DisputesRepository,
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(DealsRepository) private readonly dealsRepository: DealsRepository,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(WalletDirectory) private readonly wallets: WalletDirectory,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  async open(principal: Principal, dealId: string, claimDocId: string) {
    const deal = await this.deals.require(principal, dealId);
    const parties = await this.dealsRepository.parties(dealId);
    if (
      !parties.some(
        (party) =>
          party.party_id === principal.partyId &&
          (party.role === 'SELLER' || party.role === 'BUYER'),
      )
    ) {
      throw new DomainError('FORBIDDEN', 'Chỉ bên bán hoặc bên mua mở tranh chấp');
    }
    if (deal.onchain_deal_id === null)
      throw new DomainError('INVALID_STATE', 'Giao dịch chưa có trên hệ thống ký quỹ');
    const wallet = await this.wallets.citizen(principal);
    const claim = await this.documents.evidence(principal, claimDocId);
    const txRequest = await this.chain.prepare(
      'LandEscrow',
      'openDispute',
      [BigInt(deal.onchain_deal_id), claim.hash],
      wallet,
    );
    const id = await this.repository.open(dealId, principal.partyId ?? '', claim.id);
    return { id, txRequest };
  }

  async ruling(
    principal: Principal,
    disputeId: string,
    body: { resume: boolean; sellerShare: string; rulingDocId: string },
  ) {
    const dispute = await this.repository.byId(disputeId);
    if (dispute?.closed_at !== null)
      throw new DomainError('NOT_FOUND', 'Không có tranh chấp đang mở này');
    const deal = await this.deals.require(principal, dispute.deal_id);
    if (deal.state !== 'DISPUTED' || deal.onchain_deal_id === null)
      throw new DomainError('INVALID_STATE', 'Giao dịch không ở trạng thái tranh chấp');
    const { wallet, organizationId } = await this.wallets.staff(principal, 'ARBITER');
    await this.chain.requireRole('LandEscrow', 'ARBITER_ROLE', wallet);
    const ruling = await this.documents.evidence(principal, body.rulingDocId);
    const txRequest = await this.chain.prepare(
      'LandEscrow',
      'resolveDispute',
      [BigInt(deal.onchain_deal_id), body.resume, BigInt(body.sellerShare), ruling.hash],
      wallet,
    );
    await this.repository.setPendingRuling(disputeId, ruling.id, organizationId);
    return { txRequest };
  }
}
