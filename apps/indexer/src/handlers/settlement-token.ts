import { bankRef, type vndSettlementTokenAbi } from '@land/chain';
import { Unmatched } from './context.js';
import type { EventHandlers } from './event-types.js';

/** On chain the bank reference is only a keccak of `bank_org_id:bank_ref`, so recompute it per open row. */
function matchesRef(row: { bank_org_id: string; bank_ref: string | null }, ref: string): boolean {
  return row.bank_ref !== null && bankRef(row.bank_org_id, row.bank_ref) === ref;
}

export const settlementTokenHandlers: EventHandlers<
  typeof vndSettlementTokenAbi,
  'FundsLocked' | 'FundsPaidOut'
> = {
  FundsLocked: async (context, { amount, bankRef: ref }) => {
    const requested = await context.trx
      .selectFrom('bank_locks')
      .select(['id', 'bank_org_id', 'bank_ref', 'amount'])
      .where('status', '=', 'REQUESTED')
      .execute();
    const lock = requested.find((row) => matchesRef(row, ref));
    if (!lock) return new Unmatched('Không có lệnh phong tỏa đang chờ khớp bankRef');
    if (BigInt(lock.amount) !== amount)
      return new Unmatched(`Số tiền phong tỏa khác lệnh: ${lock.amount}`);
    await context.trx
      .updateTable('bank_locks')
      .set({ status: 'LOCKED', locked_at: context.blockTime, lock_tx: context.txHash })
      .where('id', '=', lock.id)
      .execute();
    return undefined;
  },

  FundsPaidOut: async (context, { amount, bankRef: ref }) => {
    const open = await context.trx
      .selectFrom('payouts')
      .select(['id', 'bank_org_id', 'bank_ref', 'amount', 'tax_notice_id'])
      .where('status', 'in', ['PENDING', 'SENT'])
      .where('bank_ref', 'is not', null)
      .execute();
    const payout = open.find((row) => matchesRef(row, ref));
    if (!payout) return new Unmatched('Không có lệnh chi trả đang chờ khớp bankRef');
    if (BigInt(payout.amount) !== amount)
      return new Unmatched(`Số tiền chi trả khác lệnh: ${payout.amount}`);
    await context.trx
      .updateTable('payouts')
      .set({ status: 'CONFIRMED', burn_tx: context.txHash, confirmed_at: context.blockTime })
      .where('id', '=', payout.id)
      .execute();
    if (payout.tax_notice_id !== null) {
      await context.trx
        .updateTable('tax_notices')
        .set({ paid_at: context.blockTime, receipt_no: payout.bank_ref })
        .where('id', '=', payout.tax_notice_id)
        .execute();
    }
    return undefined;
  },
};
