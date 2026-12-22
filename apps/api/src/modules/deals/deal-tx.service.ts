import { DomainError, WARNING_RESTRICTIONS } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { type Address, bytesToHex, getAddress } from 'viem';
import { AuditService } from '../../core/audit.service.js';
import type { TxRequest } from '@land/chain';
import { ChainService } from '../../core/chain.service.js';
import type { Principal } from '../../core/request.js';
import { WalletDirectory } from '../../core/wallet-directory.js';
import { DocumentsService } from '../documents/documents.service.js';
import type { DealSide } from './deal-steps.js';
import { DealsRepository } from './deals.repository.js';
import { DealsService } from './deals.service.js';

const MS_PER_SECOND = 1000n;
const seconds = (date: Date) => BigInt(date.getTime()) / MS_PER_SECOND;

export interface DealTxInput {
  action:
    | 'CREATE'
    | 'CONSENT'
    | 'APPROVE_FUNDS'
    | 'PLACE_DEPOSIT'
    | 'FUND_BALANCE'
    | 'PAY_OBLIGATION'
    | 'CLAIM_TIMEOUT'
    | 'VOTE_CANCEL'
    | 'WITHDRAW';
  warningsAcknowledged?: boolean | undefined;
  sellerShare?: string | undefined;
  amount?: string | undefined;
}

/** Who may ask for each action; LandEscrow checks again, this only refuses early with a clear reason. */
const ALLOWED: Record<DealTxInput['action'], readonly DealSide[]> = {
  CREATE: ['SELLER'],
  CONSENT: ['CO_HOLDER'],
  APPROVE_FUNDS: ['SELLER', 'BUYER'],
  PLACE_DEPOSIT: ['BUYER'],
  FUND_BALANCE: ['BUYER'],
  PAY_OBLIGATION: ['SELLER', 'BUYER'],
  CLAIM_TIMEOUT: ['SELLER', 'BUYER'],
  VOTE_CANCEL: ['SELLER', 'BUYER'],
  WITHDRAW: ['SELLER', 'BUYER'],
};

@Injectable()
export class DealTxService {
  constructor(
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(DealsRepository) private readonly repository: DealsRepository,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(WalletDirectory) private readonly wallets: WalletDirectory,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  async prepare(
    principal: Principal,
    dealId: string,
    input: DealTxInput,
  ): Promise<{ txRequest: TxRequest }> {
    const deal = await this.deals.require(principal, dealId);
    const parties = await this.repository.parties(dealId);
    const mine = parties
      .filter((party) => party.party_id === principal.partyId)
      .map((party) => party.role);
    if (!mine.some((role) => ALLOWED[input.action].includes(role)))
      throw new DomainError('FORBIDDEN', 'Bạn không phải bên được làm việc này');
    const wallet = await this.wallets.citizen(principal);
    const termsHash = deal.terms_hash ? bytesToHex(deal.terms_hash) : undefined;
    if (!termsHash) throw new DomainError('INVALID_STATE', 'Giao dịch chưa có điều khoản');
    if (input.action === 'CREATE')
      return { txRequest: await this.create(deal, parties, termsHash, wallet) };
    if (deal.onchain_deal_id === null)
      throw new DomainError('INVALID_STATE', 'Giao dịch chưa được tạo trên hệ thống ký quỹ');
    const onchainId = BigInt(deal.onchain_deal_id);
    const escrow = (functionName: string, args: readonly unknown[]) =>
      this.chain.prepare('LandEscrow', functionName, args, wallet);
    switch (input.action) {
      case 'CONSENT':
        return { txRequest: await escrow('consent', [onchainId, termsHash]) };
      case 'APPROVE_FUNDS': {
        if (!input.amount) throw new DomainError('INVALID_INPUT', 'Cần số tiền cho phép');
        return {
          txRequest: await this.chain.prepare(
            'VNDSettlementToken',
            'approve',
            [this.chain.address('LandEscrow'), BigInt(input.amount)],
            wallet,
          ),
        };
      }
      case 'PLACE_DEPOSIT':
        await this.acknowledgeWarnings(
          principal,
          deal.parcel_id,
          dealId,
          input.warningsAcknowledged === true,
        );
        return {
          txRequest: await escrow('placeDeposit', [onchainId, BigInt(deal.price), termsHash]),
        };
      case 'FUND_BALANCE':
        return { txRequest: await escrow('fundBalance', [onchainId]) };
      case 'PAY_OBLIGATION':
        return { txRequest: await escrow('payObligation', [onchainId]) };
      case 'CLAIM_TIMEOUT':
        return { txRequest: await escrow('claimTimeout', [onchainId]) };
      case 'VOTE_CANCEL':
        if (input.sellerShare === undefined)
          throw new DomainError('INVALID_INPUT', 'Cần mức tiền cọc đề nghị trả cho bên bán');
        return { txRequest: await escrow('voteCancel', [onchainId, BigInt(input.sellerShare)]) };
      case 'WITHDRAW':
        return { txRequest: await escrow('withdrawOffer', [onchainId]) };
    }
  }

  private async create(
    deal: Awaited<ReturnType<DealsService['require']>>,
    parties: Awaited<ReturnType<DealsRepository['parties']>>,
    termsHash: `0x${string}`,
    wallet: Address,
  ) {
    if (deal.state !== 'DRAFT') throw new DomainError('INVALID_STATE', 'Giao dịch đã được tạo');
    const parcel = await this.repository.parcel(deal.parcel_id);
    const buyer = parties.find((party) => party.role === 'BUYER');
    const buyerWallet = buyer ? await this.wallets.ofParty(buyer.party_id) : undefined;
    if (!parcel?.token_id || !buyerWallet)
      throw new DomainError('INVALID_STATE', 'Thiếu bản ghi thửa đất hoặc ví bên mua');
    return this.chain.prepare(
      'LandEscrow',
      'createDeal',
      [
        BigInt(parcel.token_id),
        getAddress(buyerWallet),
        BigInt(deal.price),
        BigInt(deal.deposit),
        seconds(deal.fund_by),
        seconds(deal.notarize_by),
        termsHash,
      ],
      wallet,
    );
  }

  /** Planning and recovery notices never block a sale; the buyer only confirms having read them (rule 4). */
  private async acknowledgeWarnings(
    principal: Principal,
    parcelId: string,
    dealId: string,
    acknowledged: boolean,
  ): Promise<void> {
    const warnings = (await this.repository.openRestrictions(parcelId))
      .filter((restriction) => WARNING_RESTRICTIONS.includes(restriction.kind))
      .map((restriction) => restriction.kind);
    if (warnings.length === 0) return;
    if (!acknowledged)
      throw new DomainError(
        'WARNING_NOT_ACKNOWLEDGED',
        'Bạn cần xác nhận đã đọc cảnh báo về thửa đất',
        { warnings: warnings.join(',') },
      );
    await this.audit.record({
      actor: principal,
      action: 'WARNINGS_ACKNOWLEDGED',
      entity: 'deals',
      entityId: dealId,
      purpose: 'Bên mua xác nhận đã đọc cảnh báo trước khi đặt cọc',
      detail: { warnings },
    });
  }

  /** Only the bank holding the mortgage commits the payoff that settlement sends to it. */
  async mortgageRelease(
    principal: Principal,
    dealId: string,
    body: { payoff: string; releaseDocId: string },
  ) {
    const deal = await this.deals.require(principal, dealId);
    if (deal.onchain_deal_id === null)
      throw new DomainError('INVALID_STATE', 'Giao dịch chưa có trên hệ thống ký quỹ');
    const mortgage = (await this.repository.openRestrictions(deal.parcel_id)).find(
      (restriction) => restriction.kind === 'MORTGAGE',
    );
    const { wallet, organizationId } = await this.wallets.staff(principal, 'BANK_OPS');
    if (mortgage?.mortgagee_org_id !== organizationId)
      throw new DomainError('FORBIDDEN', 'Ngân hàng của bạn không nhận thế chấp thửa đất này');
    const release = await this.documents.evidence(principal, body.releaseDocId);
    return {
      txRequest: await this.chain.prepare(
        'LandEscrow',
        'commitMortgageRelease',
        [BigInt(deal.onchain_deal_id), BigInt(body.payoff), release.hash],
        wallet,
      ),
    };
  }
}
