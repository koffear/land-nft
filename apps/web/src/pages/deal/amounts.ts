import type { DealView } from '../../api/responses.js';

export type LockPurpose = 'BALANCE' | 'SELLER_TAX' | 'BUYER_FEE';

const STILL_COUNTS = new Set(['REQUESTED', 'LOCKED']);

const lockedFor = (deal: DealView, purposes: readonly string[]) =>
  deal.money.bankLocks
    .filter((lock) => purposes.includes(lock.purpose) && STILL_COUNTS.has(lock.status))
    .reduce((sum, lock) => sum + BigInt(lock.amount), 0n);

const noticeAmount = (deal: DealView, payer: 'SELLER' | 'BUYER') =>
  BigInt(deal.taxNotices.find((notice) => notice.payerRole === payer)?.amount ?? '0');

/** What the person still has to have frozen at the bank for the current step, and why. */
export function lockPlan(
  deal: DealView,
  side: 'SELLER' | 'BUYER',
): { purpose: LockPurpose; amount: bigint } {
  if (deal.state === 'TAX_NOTICED') {
    const purpose = side === 'SELLER' ? 'SELLER_TAX' : 'BUYER_FEE';
    const due = noticeAmount(deal, side);
    return {
      purpose,
      amount: due > lockedFor(deal, [purpose]) ? due - lockedFor(deal, [purpose]) : 0n,
    };
  }
  const price = BigInt(deal.price);
  const locked = lockedFor(deal, ['DEPOSIT', 'BALANCE']);
  return { purpose: 'BALANCE', amount: price > locked ? price - locked : 0n };
}

/** The allowance to give the escrow: the whole amount for this step, frozen or about to be. */
export function approvalAmount(deal: DealView, side: 'SELLER' | 'BUYER'): bigint {
  return deal.state === 'TAX_NOTICED' ? noticeAmount(deal, side) : BigInt(deal.price);
}

export const myNotice = (deal: DealView, side: 'SELLER' | 'BUYER') =>
  deal.taxNotices.find((notice) => notice.payerRole === side);
