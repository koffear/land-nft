import { describe, expect, it } from 'vitest';
import { selectEffectiveRule } from '../src/legal-rule.js';

const rules = [
  {
    code: 'TRANSFER_CONDITIONS',
    effectiveFrom: '2024-08-01',
    effectiveTo: '2027-07-01',
    article: 45,
  },
  { code: 'TRANSFER_CONDITIONS', effectiveFrom: '2027-07-01', effectiveTo: null, article: 28 },
  { code: 'PIT_LAND_TRANSFER', effectiveFrom: '2026-07-01', effectiveTo: null, article: 14 },
];

describe('selectEffectiveRule', () => {
  it('switches rules exactly at the boundary day', () => {
    expect(selectEffectiveRule(rules, 'TRANSFER_CONDITIONS', '2027-06-30').article).toBe(45);
    expect(selectEffectiveRule(rules, 'TRANSFER_CONDITIONS', '2027-07-01').article).toBe(28);
    expect(selectEffectiveRule(rules, 'TRANSFER_CONDITIONS', '2024-08-01').article).toBe(45);
  });

  it('fails instead of guessing when no rule is in force', () => {
    expect(() => selectEffectiveRule(rules, 'TRANSFER_CONDITIONS', '2024-07-31')).toThrow(
      /No TRANSFER_CONDITIONS rule/,
    );
    expect(() => selectEffectiveRule(rules, 'PIT_LAND_TRANSFER', '2026-06-30')).toThrow(RangeError);
    expect(() => selectEffectiveRule(rules, 'UNKNOWN', '2027-01-01')).toThrow(RangeError);
  });

  it('rejects dates that are not calendar days', () => {
    expect(() => selectEffectiveRule(rules, 'PIT_LAND_TRANSFER', '2027-07-01T00:00:00Z')).toThrow(
      /YYYY-MM-DD/,
    );
  });
});
