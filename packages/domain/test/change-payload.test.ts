import { describe, expect, it } from 'vitest';
import { holdingSchema } from '../src/change-payload.js';

const party = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

describe('holdingSchema', () => {
  it('accepts a sole holder and a shared holding', () => {
    expect(
      holdingSchema.safeParse({
        form: 'SOLE',
        holders: [{ partyId: party(1), representative: true }],
      }).success,
    ).toBe(true);
    const shared = {
      form: 'SHARED',
      holders: [
        { partyId: party(1), share: '0.6', representative: true },
        { partyId: party(2), share: '0.4', representative: false },
      ],
    };
    expect(holdingSchema.safeParse(shared).success).toBe(true);
  });

  it('rejects two sole holders, a missing representative and shares outside SHARED', () => {
    const two = [
      { partyId: party(1), representative: true },
      { partyId: party(2), representative: false },
    ];
    expect(holdingSchema.safeParse({ form: 'SOLE', holders: two }).success).toBe(false);
    expect(
      holdingSchema.safeParse({
        form: 'JOINT',
        holders: [{ partyId: party(1), representative: false }],
      }).success,
    ).toBe(false);
    expect(
      holdingSchema.safeParse({
        form: 'JOINT',
        holders: [{ partyId: party(1), share: '1', representative: true }],
      }).success,
    ).toBe(false);
  });
});
