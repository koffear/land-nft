import type { DealView } from '../src/api/responses.js';

const TY = 1_000_000_000n;

/** A 3 tỷ sale with a 300 triệu deposit, as in the prompt's scenarios; tests override what they need. */
export const deal = (overrides: Partial<DealView> = {}): DealView => ({
  id: '00000000-0000-4000-8000-00000000d001',
  state: 'CREATED',
  onchainDealId: '1',
  price: (3n * TY).toString(),
  deposit: '300000000',
  fundBy: '2026-12-29T03:00:00.000Z',
  notarizeBy: '2027-01-20T03:00:00.000Z',
  termsDocId: '00000000-0000-4000-8000-000000000001',
  parcel: {
    id: '00000000-0000-4000-8000-00000000p001',
    landCode: '01001-12-345',
    areaM2: '120.5',
    landUseCode: 'ONT',
  },
  warnings: [],
  myRoles: ['BUYER'],
  parties: [
    {
      partyId: 'a',
      role: 'SELLER',
      fullName: 'Trần Thị Bán',
      mustConsent: false,
      consentedAt: null,
    },
    {
      partyId: 'b',
      role: 'BUYER',
      fullName: 'Nguyễn Văn Mua',
      mustConsent: false,
      consentedAt: null,
    },
  ],
  landHolders: [{ fullName: 'Trần Thị Bán', representative: true }],
  money: { heldInEscrow: '0', bankLocks: [], payouts: [], mortgagePayoff: null },
  taxNotices: [],
  notarizations: [],
  registration: null,
  disputes: [],
  transitions: [{ from: null, to: 'CREATED', at: '2026-12-22T02:00:00.000Z', txHash: '0xabc' }],
  nextSteps: [],
  waitingFor: [],
  ...overrides,
});
