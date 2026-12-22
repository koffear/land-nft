/** Same order as `LandRegistry.ChangeKind`; the index is the on-chain enum value. */
export const CHANGE_KINDS = [
  'MINT',
  'UPDATE_RECORD',
  'TRANSFER_NON_SALE',
  'WALLET_RECOVERY',
  'RETIRE',
] as const;

export type ChangeKind = (typeof CHANGE_KINDS)[number];

export function changeKindFromChain(value: number): ChangeKind {
  const kind = CHANGE_KINDS[value];
  if (kind === undefined) throw new RangeError(`Unknown LandRegistry.ChangeKind ${value}`);
  return kind;
}
