import { randomUUID } from 'node:crypto';
import { bankRef, landEscrowAbi } from '@land/chain';
import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { Address } from 'viem';
import { ChainService } from '../../core/chain.service.js';
import type { Principal } from '../../core/request.js';
import { VaultService } from '../../core/vault.service.js';
import { WalletDirectory } from '../../core/wallet-directory.js';
import { DealsRepository } from '../deals/deals.repository.js';
import { DealsService } from '../deals/deals.service.js';
import { PaymentsRepository } from './payments.repository.js';

type Purpose = 'DEPOSIT' | 'BALANCE' | 'SELLER_TAX' | 'BUYER_FEE';

@Injectable()
export class PaymentsService {
  private treasury: Address | undefined;

  constructor(
    @Inject(PaymentsRepository) private readonly repository: PaymentsRepository,
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(DealsRepository) private readonly dealsRepository: DealsRepository,
    @Inject(WalletDirectory) private readonly wallets: WalletDirectory,
    @Inject(VaultService) private readonly vault: VaultService,
    @Inject(ChainService) private readonly chain: ChainService,
  ) {}

  /** The bank freezes the party's own money and mints receipts to their wallet; nothing moves yet. */
  banks() {
    return this.repository.banks();
  }

  async requestLock(
    principal: Principal,
    dealId: string,
    body: { purpose: Purpose; amount: string; bankOrgId: string },
  ) {
    const deal = await this.deals.require(principal, dealId);
    if (deal.state === 'SETTLED' || deal.state === 'REFUNDED')
      throw new DomainError('INVALID_STATE', 'Giao dịch đã kết thúc');
    const side = body.purpose === 'SELLER_TAX' ? 'SELLER' : 'BUYER';
    const parties = await this.dealsRepository.parties(dealId);
    if (!parties.some((party) => party.party_id === principal.partyId && party.role === side))
      throw new DomainError('FORBIDDEN', 'Khoản này do bên kia nộp');
    if (!(await this.repository.bank(body.bankOrgId)))
      throw new DomainError('INVALID_INPUT', 'Không có ngân hàng này');
    const wallet = await this.wallets.citizen(principal);
    const id = randomUUID();
    const reference = `LOCK-${id}`;
    await this.repository.requestLock(
      {
        id,
        deal_id: dealId,
        bank_org_id: body.bankOrgId,
        party_id: principal.partyId ?? '',
        purpose: body.purpose,
        amount: body.amount,
        bank_ref: reference,
        account_enc: this.vault.sealText(wallet),
      },
      {
        kind: 'LOCK',
        account: wallet,
        amount: body.amount,
        bankRef: bankRef(body.bankOrgId, reference),
      },
    );
    return { id, status: 'REQUESTED' as const };
  }

  /** Payouts appear when the indexer sees Settled, Refunded or ObligationPaid; each becomes one bank order. */
  async schedulePayouts(): Promise<void> {
    for (const payout of await this.repository.unscheduledPayouts()) {
      const account = await this.beneficiary(payout);
      const reference = `PAY-${payout.id}`;
      await this.repository.schedulePayout(payout.id, reference, {
        kind: 'PAYOUT',
        account,
        amount: payout.amount,
        bankRef: bankRef(payout.bank_org_id, reference),
      });
    }
  }

  private async beneficiary(payout: {
    deal_id: string;
    bank_org_id: string;
    beneficiary: 'SELLER' | 'LENDER' | 'TREASURY' | 'BUYER_REFUND';
  }): Promise<Address> {
    if (payout.beneficiary === 'TREASURY') {
      this.treasury ??= await this.chain.client.readContract({
        address: this.chain.address('LandEscrow'),
        abi: landEscrowAbi,
        functionName: 'treasury',
      });
      return this.treasury;
    }
    const wallet =
      payout.beneficiary === 'LENDER'
        ? await this.wallets.ofOrganization(payout.bank_org_id)
        : await this.partyWallet(
            payout.deal_id,
            payout.beneficiary === 'SELLER' ? 'SELLER' : 'BUYER',
          );
    if (!wallet)
      throw new Error(`Không xác định được ví nhận tiền cho khoản chi ${payout.beneficiary}`);
    return wallet;
  }

  private async partyWallet(dealId: string, role: 'SELLER' | 'BUYER') {
    const party = await this.repository.dealSideParty(dealId, role);
    return party ? this.wallets.ofParty(party.party_id) : undefined;
  }

  applyBankEvent(event: {
    idempotencyKey: string;
    status: 'ACCEPTED' | 'CONFIRMED' | 'FAILED';
    txHash: string | null;
    reason: string | null;
  }): Promise<boolean> {
    if (event.status === 'ACCEPTED') return Promise.resolve(true);
    return this.repository.applyBankResult(
      event.idempotencyKey,
      event.status,
      event.txHash?.toLowerCase() ?? null,
      event.reason,
    );
  }
}
