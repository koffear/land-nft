const VND_GROUPING = new Intl.NumberFormat('vi-VN');

/** VND has no fractional unit; amounts are always bigint. Example: 3.000.000.000 ₫ */
export function formatVnd(amount: bigint): string {
  return `${VND_GROUPING.format(amount)} ₫`;
}
