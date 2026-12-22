import { DomainError, applyRate } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { decodeCursor, page } from '../../core/pagination.js';
import { LegalRuleService, todayInVietnam } from '../legal-rules/legal-rules.service.js';
import { AmlRepository } from './aml.repository.js';

const DAY_MS = 86_400_000;
const SEVERITY = { LARGE_VALUE: 1, FREQUENT_DEALS: 2, PRICE_DEVIATION: 2 } as const;

/** Area in m² has two decimals: compare in hundredths so no float touches money. */
const AREA_SCALE = 100n;
const hundredths = (area: string) => {
  const [whole = '0', fraction = ''] = area.split('.');
  return BigInt(whole) * AREA_SCALE + BigInt(fraction.padEnd(2, '0').slice(0, 2));
};

/** Three alerts for a person to review, never a block (prompt 9.4); thresholds are illustrative. */
@Injectable()
export class AmlService {
  constructor(
    @Inject(AmlRepository) private readonly repository: AmlRepository,
    @Inject(LegalRuleService) private readonly rules: LegalRuleService,
  ) {}

  async screen(dealId: string): Promise<void> {
    const rule = await this.rules.resolve('AML_THRESHOLDS', todayInVietnam());
    const deal = await this.repository.deal(dealId);
    const price = BigInt(deal.price);
    const alerts: Parameters<AmlRepository['insert']>[0] = [];
    const alert = (code: keyof typeof SEVERITY, partyId: string | null, note: string) =>
      alerts.push({
        deal_id: dealId,
        party_id: partyId,
        rule_code: code,
        severity: SEVERITY[code],
        note,
      });

    if (price > BigInt(LegalRuleService.text(rule, 'large_transaction_vnd')))
      alert(
        'LARGE_VALUE',
        null,
        'Giá trị giao dịch vượt ngưỡng báo cáo (giá trị minh họa, cần đối chiếu)',
      );

    const since = new Date(
      deal.created_at.getTime() -
        Number(LegalRuleService.text(rule, 'frequent_window_days')) * DAY_MS,
    );
    const limit = Number(LegalRuleService.text(rule, 'frequent_deal_count'));
    for (const side of await this.repository.sides(dealId)) {
      if ((await this.repository.dealsSince(side.party_id, since)) > limit)
        alert(
          'FREQUENT_DEALS',
          side.party_id,
          `Nhiều giao dịch trong ${LegalRuleService.text(rule, 'frequent_window_days')} ngày`,
        );
    }

    const references = rule.params.reference_price_per_m2;
    const perM2: unknown =
      typeof references === 'object' && references !== null
        ? Reflect.get(references, deal.land_use_code)
        : undefined;
    if (typeof perM2 === 'string') {
      const reference = (BigInt(perM2) * hundredths(deal.area_m2)) / AREA_SCALE;
      const allowed = applyRate(reference, LegalRuleService.text(rule, 'price_deviation_ratio'));
      const gap = price > reference ? price - reference : reference - price;
      if (gap > allowed)
        alert(
          'PRICE_DEVIATION',
          null,
          'Giá lệch xa giá tham chiếu (giá trị minh họa, cần đối chiếu)',
        );
    }
    await this.repository.insert(alerts);
  }

  async list(query: { cursor?: string | undefined; limit: number }) {
    const after = decodeCursor(query.cursor);
    if (after !== undefined && Number.isNaN(Date.parse(after)))
      throw new DomainError('INVALID_INPUT', 'Con trỏ phân trang không hợp lệ');
    const rows = await this.repository.list(after, query.limit);
    const { items, nextCursor } = page(rows, query.limit, (row) => row.created_at.toISOString());
    return {
      items: items.map((row) => ({ ...row, created_at: row.created_at.toISOString() })),
      nextCursor,
    };
  }
}
