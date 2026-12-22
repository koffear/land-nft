/** Dates are ISO `YYYY-MM-DD` calendar days; `effectiveTo` is exclusive, null means open-ended. */
export interface EffectiveRule {
  code: string;
  effectiveFrom: string;
  effectiveTo: string | null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The rule in force on `onDate`. Ranges of one code never overlap (enforced in the database). */
export function selectEffectiveRule<T extends EffectiveRule>(
  rules: readonly T[],
  code: string,
  onDate: string,
): T {
  if (!ISO_DATE.test(onDate)) throw new RangeError(`Expected YYYY-MM-DD, got ${onDate}`);
  const rule = rules.find(
    (candidate) =>
      candidate.code === code &&
      candidate.effectiveFrom <= onDate &&
      (candidate.effectiveTo === null || onDate < candidate.effectiveTo),
  );
  if (rule === undefined) throw new RangeError(`No ${code} rule in force on ${onDate}`);
  return rule;
}
