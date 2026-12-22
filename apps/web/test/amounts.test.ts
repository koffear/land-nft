import { describe, expect, it } from 'vitest';
import { approvalAmount, lockPlan } from '../src/pages/deal/amounts.js';
import { deal } from './fixtures.js';

const notice = (payerRole: 'SELLER' | 'BUYER', amount: string) => ({
  id: payerRole,
  obligation: payerRole === 'SELLER' ? 'PIT' : 'REGISTRATION_FEE',
  payerRole,
  amount,
  estimate: null,
  exemptionReason: null,
  dueDate: null,
  paidAt: null,
  noticeNo: 'TB-1',
  documentId: null,
});

describe('số tiền cần phong tỏa', () => {
  it('asks the buyer for the whole price before the deposit, less what is already frozen', () => {
    expect(lockPlan(deal(), 'BUYER')).toEqual({ purpose: 'BALANCE', amount: 3_000_000_000n });
    const partly = deal({
      state: 'DEPOSITED',
      money: {
        heldInEscrow: '300000000',
        bankLocks: [
          { id: '1', purpose: 'BALANCE', amount: '1000000000', status: 'LOCKED' },
          { id: '2', purpose: 'BALANCE', amount: '5', status: 'RELEASED' },
        ],
        payouts: [],
        mortgagePayoff: null,
      },
    });
    expect(lockPlan(partly, 'BUYER').amount).toBe(2_000_000_000n);
  });

  it('takes tax amounts from the notice, never from an estimate', () => {
    const noticed = deal({
      state: 'TAX_NOTICED',
      taxNotices: [notice('SELLER', '60000000'), notice('BUYER', '15000000')],
    });
    expect(lockPlan(noticed, 'SELLER')).toEqual({ purpose: 'SELLER_TAX', amount: 60_000_000n });
    expect(lockPlan(noticed, 'BUYER')).toEqual({ purpose: 'BUYER_FEE', amount: 15_000_000n });
    expect(approvalAmount(noticed, 'BUYER')).toBe(15_000_000n);
    const locked = deal({
      ...noticed,
      money: {
        heldInEscrow: '0',
        bankLocks: [{ id: '1', purpose: 'BUYER_FEE', amount: '15000000', status: 'REQUESTED' }],
        payouts: [],
        mortgagePayoff: null,
      },
    });
    expect(lockPlan(locked, 'BUYER').amount).toBe(0n);
  });

  it('lets the escrow pull the price in the funding steps', () => {
    expect(approvalAmount(deal({ state: 'DEPOSITED' }), 'BUYER')).toBe(3_000_000_000n);
  });
});
