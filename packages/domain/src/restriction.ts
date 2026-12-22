/** Bit values of the `LandRegistry` restriction flags (prompt 6.2). */
export const RESTRICTION_FLAGS = {
  DISPUTE: 1 << 0,
  SEIZURE: 1 << 1,
  INJUNCTION: 1 << 2,
  RECOVERY_DECISION: 1 << 3,
  MORTGAGE: 1 << 4,
  INFO_PLANNING: 1 << 8,
  INFO_RECOVERY_NOTICE: 1 << 9,
} as const;

export type RestrictionKind = keyof typeof RESTRICTION_FLAGS;

export const RESTRICTION_KINDS = Object.keys(RESTRICTION_FLAGS) as RestrictionKind[];

/** These four stop any trade; MORTGAGE needs a release commitment; INFO_* only warn. */
export const BLOCKING_RESTRICTIONS: readonly RestrictionKind[] = [
  'DISPUTE',
  'SEIZURE',
  'INJUNCTION',
  'RECOVERY_DECISION',
];

export const WARNING_RESTRICTIONS: readonly RestrictionKind[] = [
  'INFO_PLANNING',
  'INFO_RECOVERY_NOTICE',
];

export function restrictionsFromBitmask(mask: number): RestrictionKind[] {
  return RESTRICTION_KINDS.filter((kind) => (mask & RESTRICTION_FLAGS[kind]) !== 0);
}
