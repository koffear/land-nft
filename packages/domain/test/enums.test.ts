import { describe, expect, it } from 'vitest';
import { changeKindFromChain } from '../src/change-kind.js';
import { DEAL_STATES, dealStateFromChain } from '../src/deal-state.js';
import { RESTRICTION_FLAGS, restrictionsFromBitmask } from '../src/restriction.js';

describe('on-chain enum mapping', () => {
  it('maps LandEscrow.State values in contract order', () => {
    expect(dealStateFromChain(0)).toBe('NONE');
    expect(dealStateFromChain(7)).toBe('REGISTERING');
    expect(dealStateFromChain(10)).toBe('DISPUTED');
    expect(() => dealStateFromChain(11)).toThrow(RangeError);
  });

  it('replaces NONE with DRAFT for database states', () => {
    expect(DEAL_STATES[0]).toBe('DRAFT');
    expect(DEAL_STATES).not.toContain('NONE');
    expect(DEAL_STATES).toHaveLength(11);
  });

  it('maps LandRegistry.ChangeKind values', () => {
    expect(changeKindFromChain(0)).toBe('MINT');
    expect(changeKindFromChain(4)).toBe('RETIRE');
    expect(() => changeKindFromChain(5)).toThrow(RangeError);
  });

  it('decodes a restriction bitmask into kinds', () => {
    const mask = RESTRICTION_FLAGS.SEIZURE | RESTRICTION_FLAGS.INFO_PLANNING;
    expect(mask).toBe(0b1_0000_0010);
    expect(restrictionsFromBitmask(mask)).toEqual(['SEIZURE', 'INFO_PLANNING']);
    expect(restrictionsFromBitmask(0)).toEqual([]);
  });
});
