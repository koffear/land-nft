import { describe, expect, it } from 'vitest';
import { applyRate, formatVnd } from '../src/money.js';

describe('formatVnd', () => {
  it('groups thousands with dots and appends the đồng sign', () => {
    expect(formatVnd(3_000_000_000n)).toBe('3.000.000.000 ₫');
    expect(formatVnd(0n)).toBe('0 ₫');
  });

  it('keeps precision beyond Number.MAX_SAFE_INTEGER', () => {
    expect(formatVnd(9_007_199_254_740_993n)).toBe('9.007.199.254.740.993 ₫');
  });
});

describe('applyRate', () => {
  it('multiplies by a decimal rate without floating point', () => {
    expect(applyRate(3_000_000_000n, '0.02')).toBe(60_000_000n);
    expect(applyRate(3_000_000_000n, '0.005')).toBe(15_000_000n);
    expect(applyRate(9_007_199_254_740_993n, '1')).toBe(9_007_199_254_740_993n);
  });

  it('rounds down to whole đồng and rejects malformed rates', () => {
    expect(applyRate(999n, '0.005')).toBe(4n);
    expect(() => applyRate(1n, '2%')).toThrow(RangeError);
    expect(() => applyRate(1n, '-0.1')).toThrow(RangeError);
  });
});
