import type { landEscrowAbi } from '@land/chain';
import { setChainContext } from '@land/db';
import { CLOSED_DEAL_STATES, type DealState, type Holding, dealStateFromChain } from '@land/domain';
import type { Address } from 'viem';
import {
  type EventContext,
  Unmatched,
  dealByOnchainId,
  documentIdByHash,
  lower,
  partyOfWallet,
  staffOf,
  toBytes,
} from './context.js';
import type { EventHandlers } from './event-types.js';
import { replaceHoldings } from './holdings.js';

type Deal = NonNullable<Awaited<ReturnType<typeof dealByOnchainId>>>;
type Beneficiary = 'SELLER' | 'LENDER' | 'TREASURY' | 'BUYER_REFUND';

const NO_DEAL = 'Không có giao dịch với dealId này';

async function actorUserId(context: EventContext, address: Address): Promise<string | null> {
  const row = await context.trx
    .selectFrom('wallets')
    .leftJoin('parties', 'parties.id', 'wallets.party_id')
    .select(['wallets.staff_user_id', 'parties.user_id'])
    .where('wallets.address', '=', lower(address))
    .executeTakeFirst();
  return row?.staff_user_id ?? row?.user_id ?? null;
}

/** The escrow bank of a deal is the bank that froze its funds. */
async function dealBank(context: EventContext, dealId: string): Promise<string | undefined> {
  const row = await context.trx
    .selectFrom('bank_locks')
    .select('bank_org_id')
    .where('deal_id', '=', dealId)
    .executeTakeFirst();
  return row?.bank_org_id;
}

async function createPayouts(
  context: EventContext,
  deal: Deal,
  amounts: {
    beneficiary: Beneficiary;
    amount: bigint;
    bankOrgId?: string | null;
    taxNoticeId?: string;
  }[],
): Promise<Unmatched | undefined> {
  const due = amounts.filter(({ amount }) => amount > 0n);
  if (due.length === 0) return undefined;
  const escrowBank = await dealBank(context, deal.id);
  const rows = [];
  for (const { beneficiary, amount, bankOrgId, taxNoticeId } of due) {
    const bank = bankOrgId ?? escrowBank;
    if (bank === undefined)
      return new Unmatched(`Không xác định được ngân hàng chi trả cho ${beneficiary}`);
    rows.push({
      deal_id: deal.id,
      bank_org_id: bank,
      beneficiary,
      amount: amount.toString(),
      tax_notice_id: taxNoticeId ?? null,
    });
  }
  await context.trx.insertInto('payouts').values(rows).execute();
  return undefined;
}

/** Links the evidence document of a state change to the record it proves (prompt 8.3). */
async function linkEvidence(
  context: EventContext,
  deal: Deal,
  next: DealState,
  evidenceDoc: string | undefined,
) {
  // A closed deal has paid out or refunded every frozen amount, so no freeze stands any more.
  if (CLOSED_DEAL_STATES.includes(next)) {
    await context.trx
      .updateTable('bank_locks')
      .set({ status: 'RELEASED', released_at: context.blockTime })
      .where('deal_id', '=', deal.id)
      .where('status', '=', 'LOCKED')
      .execute();
  }
  if (next === 'SETTLED') {
    await context.trx
      .updateTable('registrations')
      .set({ settle_tx: context.txHash })
      .where('deal_id', '=', deal.id)
      .execute();
  }
  if (evidenceDoc === undefined) return;
  await context.trx
    .updateTable('notarizations')
    .set({ tx_hash: context.txHash })
    .where('deal_id', '=', deal.id)
    .where('document_id', '=', evidenceDoc)
    .execute();
  if (deal.state === 'DISPUTED') {
    await context.trx
      .updateTable('disputes')
      .set({
        ruling_doc: evidenceDoc,
        outcome: next === 'REFUNDED' ? 'SPLIT' : 'RESUME',
        ruling_tx: context.txHash,
        closed_at: context.blockTime,
      })
      .where('deal_id', '=', deal.id)
      .where('pending_ruling_doc', '=', evidenceDoc)
      .where('closed_at', 'is', null)
      .execute();
  }
}

async function buyerHolding(context: EventContext, deal: Deal): Promise<Holding> {
  const buyers = await context.trx
    .selectFrom('deal_parties')
    .select(['party_id', 'role', 'buyer_share'])
    .where('deal_id', '=', deal.id)
    .where('role', 'in', ['BUYER', 'CO_BUYER'])
    .orderBy('role')
    .execute();
  const form = deal.buyer_form ?? 'SOLE';
  return {
    form,
    holders: buyers.map((buyer) => ({
      partyId: buyer.party_id,
      representative: buyer.role === 'BUYER',
      ...(form === 'SHARED' && buyer.buyer_share !== null ? { share: buyer.buyer_share } : {}),
    })),
  };
}

export const escrowHandlers: EventHandlers<
  typeof landEscrowAbi,
  | 'DealCreated'
  | 'Consented'
  | 'StateChanged'
  | 'MortgageReleaseCommitted'
  | 'ObligationPaid'
  | 'Settled'
  | 'Refunded'
  | 'CancelVoted'
> = {
  DealCreated: async (context, { dealId, tokenId, price, termsHash }) => {
    const matched = await context.trx
      .updateTable('deals')
      .set({ onchain_deal_id: dealId.toString() })
      .where('state', '=', 'DRAFT')
      .where('onchain_deal_id', 'is', null)
      .where('terms_hash', '=', toBytes(termsHash))
      .where('price', '=', price.toString())
      .where('parcel_id', 'in', (query) =>
        query.selectFrom('parcels').select('id').where('token_id', '=', tokenId.toString()),
      )
      .executeTakeFirst();
    return matched.numUpdatedRows === 0n
      ? new Unmatched('Không có giao dịch nháp khớp điều khoản và giá')
      : undefined;
  },

  Consented: async (context, { dealId, by }) => {
    const deal = await dealByOnchainId(context, dealId);
    const partyId = await partyOfWallet(context, by);
    if (!deal || !partyId) return new Unmatched('Không xác định được giao dịch hoặc người đồng ý');
    const consented = await context.trx
      .updateTable('deal_parties')
      .set({ consented_at: context.blockTime })
      .where('deal_id', '=', deal.id)
      .where('party_id', '=', partyId)
      .where('must_consent', '=', true)
      .executeTakeFirst();
    return consented.numUpdatedRows === 0n
      ? new Unmatched('Người ký không phải người phải đồng ý')
      : undefined;
  },

  StateChanged: async (context, { dealId, state, actor, evidenceHash }) => {
    const deal = await dealByOnchainId(context, dealId);
    if (!deal) return new Unmatched(NO_DEAL);
    const next = dealStateFromChain(state);
    if (next === 'NONE') return new Unmatched('Trạng thái NONE không phải là một bước chuyển');
    const evidenceDoc = await documentIdByHash(context, evidenceHash);
    await setChainContext(context.trx, {
      txHash: context.txHash,
      actorId: await actorUserId(context, actor),
      evidenceDoc: evidenceDoc ?? null,
    });
    await context.trx
      .updateTable('deals')
      .set({ state: next, closed_at: CLOSED_DEAL_STATES.includes(next) ? context.blockTime : null })
      .where('id', '=', deal.id)
      .execute();
    await linkEvidence(context, deal, next, evidenceDoc);
    return undefined;
  },

  MortgageReleaseCommitted: async (context, { dealId, lender, payoff, releaseHash }) => {
    const deal = await dealByOnchainId(context, dealId);
    const releaseDoc = await documentIdByHash(context, releaseHash);
    const lenderOrg = (await staffOf(context, lender))?.organizationId;
    if (!deal || !releaseDoc || !lenderOrg)
      return new Unmatched('Không ghép được giao dịch, văn bản giải chấp hoặc ngân hàng');
    const mortgage = await context.trx
      .selectFrom('restrictions')
      .select('secured_amount')
      .where('parcel_id', '=', deal.parcel_id)
      .where('kind', '=', 'MORTGAGE')
      .where('lifted_at', 'is', null)
      .executeTakeFirst();
    await context.trx
      .insertInto('reconciliations')
      .values({
        scope: 'RESTRICTION',
        entity_id: deal.id,
        db_value: mortgage?.secured_amount ?? null,
        source_value: payoff.toString(),
        matched: mortgage?.secured_amount === payoff.toString(),
      })
      .execute();
    await context.trx
      .updateTable('deals')
      .set({
        lender_org_id: lenderOrg,
        lender_payoff: payoff.toString(),
        release_doc: releaseDoc,
        release_tx: context.txHash,
      })
      .where('id', '=', deal.id)
      .execute();
    return undefined;
  },

  ObligationPaid: async (context, { dealId, payer, amount, taxNoticeHash }) => {
    const deal = await dealByOnchainId(context, dealId);
    const payerParty = await partyOfWallet(context, payer);
    if (!deal || !payerParty) return new Unmatched('Không xác định được giao dịch hoặc người nộp');
    // Each side pays its own obligation: the seller the PIT, the buyer the registration fee.
    const side = await context.trx
      .selectFrom('deal_parties')
      .select('role')
      .where('deal_id', '=', deal.id)
      .where('party_id', '=', payerParty)
      .where('role', 'in', ['SELLER', 'BUYER'])
      .executeTakeFirst();
    const payerRole = side?.role === 'SELLER' || side?.role === 'BUYER' ? side.role : undefined;
    if (!payerRole) return new Unmatched('Người nộp không phải bên bán hay bên mua');
    const notice = await context.trx
      .selectFrom('tax_notices')
      .innerJoin('documents', 'documents.id', 'tax_notices.document_id')
      .select(['tax_notices.id', 'tax_notices.amount'])
      .where('tax_notices.deal_id', '=', deal.id)
      .where('tax_notices.payer_role', '=', payerRole)
      .where('documents.content_hash', '=', toBytes(taxNoticeHash))
      .executeTakeFirst();
    if (!notice) return new Unmatched('Không có thông báo thuế khớp người nộp và noticeHash');
    if (BigInt(notice.amount) !== amount)
      return new Unmatched(`Số đã nộp khác thông báo thuế: ${notice.amount}`);
    return createPayouts(context, deal, [
      { beneficiary: 'TREASURY', amount, taxNoticeId: notice.id },
    ]);
  },

  Settled: async (context, { dealId, toSeller, toLender }) => {
    const deal = await dealByOnchainId(context, dealId);
    if (!deal) return new Unmatched(NO_DEAL);
    await replaceHoldings(context, deal.parcel_id, await buyerHolding(context, deal));
    return createPayouts(context, deal, [
      { beneficiary: 'SELLER', amount: toSeller },
      { beneficiary: 'LENDER', amount: toLender, bankOrgId: deal.lender_org_id },
    ]);
  },

  // withdrawOffer refunds zero: the deal closes through StateChanged and no payout is created.
  Refunded: async (context, { dealId, toBuyer, toSeller }) => {
    const deal = await dealByOnchainId(context, dealId);
    if (!deal) return new Unmatched(NO_DEAL);
    return createPayouts(context, deal, [
      { beneficiary: 'BUYER_REFUND', amount: toBuyer },
      { beneficiary: 'SELLER', amount: toSeller },
    ]);
  },

  CancelVoted: async (context, { dealId, by, sellerShare }) => {
    const deal = await dealByOnchainId(context, dealId);
    const voter = await partyOfWallet(context, by);
    if (!deal || !voter)
      return new Unmatched('Không xác định được giao dịch hoặc người đề nghị hủy');
    const counterparts = await context.trx
      .selectFrom('deal_parties')
      .innerJoin('parties', 'parties.id', 'deal_parties.party_id')
      .select('parties.user_id')
      .where('deal_parties.deal_id', '=', deal.id)
      .where('deal_parties.role', 'in', ['SELLER', 'BUYER'])
      .where('deal_parties.party_id', '<>', voter)
      .where('parties.user_id', 'is not', null)
      .execute();
    const recipients = counterparts.flatMap((row) => (row.user_id === null ? [] : [row.user_id]));
    if (recipients.length > 0) {
      await context.trx
        .insertInto('notifications')
        .values(
          recipients.map((userId) => ({
            user_id: userId,
            template: 'DEAL_CANCEL_VOTED',
            payload: { dealId: deal.id, sellerShare: sellerShare.toString() },
          })),
        )
        .execute();
    }
    return undefined;
  },
};
