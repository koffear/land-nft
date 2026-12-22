/**
 * Legal parameters from prompt 7.4. Rates are decimal strings so no float rounding reaches money.
 * Ranges are half-open `[from,to)` calendar days; the rule in force is chosen by date (rule 9).
 */
export const LEGAL_RULES = [
  {
    code: 'PIT_LAND_TRANSFER',
    citation: 'Luật 109/2025/QH15, Điều 14',
    params: { rate: '0.02' },
    effective: '[2026-07-01,)',
  },
  {
    code: 'REGISTRATION_FEE',
    citation: 'Nghị định 10/2022/NĐ-CP (cần đối chiếu)',
    params: { rate: '0.005' },
    effective: '[2022-03-01,)',
  },
  {
    code: 'TRANSFER_CONDITIONS',
    citation: 'Luật Đất đai 31/2024/QH15, Điều 45',
    params: { article: 45 },
    effective: '[2024-08-01,2027-07-01)',
  },
  {
    code: 'TRANSFER_CONDITIONS',
    citation: 'Luật Đất đai 47/2026/QH16, Điều 28',
    params: { article: 28 },
    effective: '[2027-07-01,)',
  },
  {
    code: 'AML_THRESHOLDS',
    citation: 'Giá trị minh họa, cần đối chiếu',
    params: { illustrative: true, large_transaction_vnd: '400000000' },
    effective: '[2026-01-01,)',
  },
] as const;
