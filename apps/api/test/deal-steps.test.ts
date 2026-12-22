import { describe, expect, it } from 'vitest';
import { type DealFacts, type Step, nextSteps, stepsFor } from '../src/modules/deals/deal-steps.js';

const base: DealFacts = {
  state: 'CREATED',
  now: new Date('2027-01-01T00:00:00Z'),
  fundBy: new Date('2027-01-08T00:00:00Z'),
  notarizeBy: new Date('2027-01-31T00:00:00Z'),
  consentsLeft: 0,
  hasMortgage: false,
  releaseCommitted: false,
  sellerTaxDue: true,
  buyerFeeDue: true,
};

const actions = (facts: Partial<DealFacts>, actor: Step['actor']) =>
  stepsFor(nextSteps({ ...base, ...facts }), new Set([actor])).map((step) => step.action);

describe('nextSteps', () => {
  it('holds the deposit back until every co-holder has consented', () => {
    expect(actions({ consentsLeft: 1 }, 'BUYER')).not.toContain('PLACE_DEPOSIT');
    expect(actions({ consentsLeft: 1 }, 'CO_HOLDER')).toEqual(['CONSENT']);
    expect(actions({ consentsLeft: 0 }, 'BUYER')).toContain('PLACE_DEPOSIT');
  });

  it('offers claiming a timeout only after the deadline', () => {
    expect(actions({ state: 'DEPOSITED' }, 'SELLER')).not.toContain('CLAIM_TIMEOUT');
    expect(
      actions({ state: 'DEPOSITED', now: new Date('2027-01-09T00:00:00Z') }, 'SELLER'),
    ).toContain('CLAIM_TIMEOUT');
  });

  it('asks the mortgagee for a release commitment until it is made', () => {
    expect(actions({ state: 'FUNDED', hasMortgage: true }, 'MORTGAGEE')).toEqual([
      'MORTGAGE_RELEASE',
    ]);
    expect(
      actions({ state: 'FUNDED', hasMortgage: true, releaseCommitted: true }, 'MORTGAGEE'),
    ).toEqual([]);
  });

  it('lets each side pay only its own obligation', () => {
    expect(actions({ state: 'TAX_NOTICED', sellerTaxDue: false }, 'SELLER')).not.toContain(
      'PAY_OBLIGATION',
    );
    expect(actions({ state: 'TAX_NOTICED', sellerTaxDue: false }, 'BUYER')).toEqual([
      'LOCK_FUNDS',
      'APPROVE_FUNDS',
      'PAY_OBLIGATION',
      'DISPUTE',
    ]);
  });

  it('has nothing left once the deal is closed', () => {
    expect(nextSteps({ ...base, state: 'SETTLED' })).toEqual([]);
    expect(nextSteps({ ...base, state: 'REFUNDED' })).toEqual([]);
  });
});
