const VND_GROUPING = new Intl.NumberFormat('vi-VN');

/** VND has no fractional unit; amounts are always bigint. Example: 3.000.000.000 ₫ */
export function formatVnd(amount: bigint): string {
  return `${VND_GROUPING.format(amount)} ₫`;
}

const RATE = /^(0|[1-9]\d*)(\.\d+)?$/;

/** `amount × rate` for a decimal-string rate from legal_rules, rounded down to whole đồng. */
export function applyRate(amount: bigint, rate: string): bigint {
  const match = RATE.exec(rate);
  if (!match) throw new RangeError(`Tỷ lệ không hợp lệ: ${rate}`);
  const fraction = (match[2] ?? '.').slice(1);
  const scaled = BigInt(`${match[1] ?? '0'}${fraction}`);
  return (amount * scaled) / 10n ** BigInt(fraction.length);
}
