import { DomainError, selectEffectiveRule } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { LegalRulesRepository } from './legal-rules.repository.js';

export interface LegalRule {
  id: string;
  code: string;
  citation: string;
  params: Record<string, unknown>;
  effectiveFrom: string;
  effectiveTo: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Legal parameters come only from legal_rules, chosen by date (rule 9). */
@Injectable()
export class LegalRuleService {
  constructor(@Inject(LegalRulesRepository) private readonly repository: LegalRulesRepository) {}

  async resolve(code: string, onDate: string): Promise<LegalRule> {
    const rules = (await this.repository.byCode(code)).map((row) => ({
      ...row,
      params: isRecord(row.params) ? row.params : {},
    }));
    try {
      return selectEffectiveRule(rules, code, onDate);
    } catch (error) {
      // selectEffectiveRule throws RangeError when no rule is in force: a configuration gap, not a user error.
      if (!(error instanceof RangeError)) throw error;
      throw new DomainError(
        'LEGAL_RULE_MISSING',
        `Không có quy tắc ${code} hiệu lực ngày ${onDate}`,
        { code, onDate },
      );
    }
  }

  /** A decimal-string parameter such as a rate or a threshold. */
  static text(rule: LegalRule, name: string): string {
    const value = rule.params[name];
    if (typeof value !== 'string')
      throw new DomainError('LEGAL_RULE_MISSING', `Quy tắc ${rule.code} thiếu tham số ${name}`, {
        code: rule.code,
        name,
      });
    return value;
  }
}

/** Today in Vietnam, YYYY-MM-DD: legal dates follow local calendar days. */
export function todayInVietnam(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);
}
