import { describe, expect, it } from 'vitest';
import { formatVnd } from '../src/money.js';

describe('formatVnd', () => {
  it('groups thousands with dots and appends the đồng sign', () => {
    expect(formatVnd(3_000_000_000n)).toBe('3.000.000.000 ₫');
    expect(formatVnd(0n)).toBe('0 ₫');
  });

  it('keeps precision beyond Number.MAX_SAFE_INTEGER', () => {
    expect(formatVnd(9_007_199_254_740_993n)).toBe('9.007.199.254.740.993 ₫');
  });
});
