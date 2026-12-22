import type { DealView } from '../../api/responses.js';
import { money } from '../../copy/format.js';
import { BENEFICIARY_LABEL, LOCK_PURPOSE_LABEL, MONEY_STATUS_LABEL } from '../../copy/labels.js';
import { Facts, Section } from '../../ui/layout.js';

const label = (map: Record<string, string>, key: string) => map[key] ?? key;

/** Answers 1 and 2 of the tracker: where the money is, and who holds the land right now. */
export function MoneyAndLand({ deal }: { deal: DealView }) {
  const settled = deal.state === 'SETTLED';
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Section title="Tiền đang ở đâu">
        <p className="text-2xl font-bold">{money(deal.money.heldInEscrow)}</p>
        <p className="text-ink-muted">
          đang được giữ trong hệ thống ký quỹ; không bên nào tự rút được.
        </p>
        {deal.money.bankLocks.length > 0 && (
          <>
            <h3 className="font-semibold">Phong tỏa ở ngân hàng</h3>
            <Facts
              items={deal.money.bankLocks.map((lock) => [
                `${label(LOCK_PURPOSE_LABEL, lock.purpose)} · ${label(MONEY_STATUS_LABEL, lock.status)}`,
                money(lock.amount),
              ])}
            />
          </>
        )}
        {deal.money.payouts.length > 0 && (
          <>
            <h3 className="font-semibold">Đã chi trả</h3>
            <Facts
              items={deal.money.payouts.map((payout, index) => [
                `${label(BENEFICIARY_LABEL, payout.beneficiary)} (${index + 1})`,
                `${money(payout.amount)} · ${label(MONEY_STATUS_LABEL, payout.status)}`,
              ])}
            />
          </>
        )}
        {deal.money.mortgagePayoff && (
          <p>
            Ngân hàng nhận chấp sẽ thu {money(deal.money.mortgagePayoff)} khi sang tên; bên bán nhận
            phần còn lại.
          </p>
        )}
      </Section>
      <Section title="Đất đang thuộc về ai">
        <ul className="space-y-1">
          {deal.landHolders.map((holder) => (
            <li key={holder.fullName}>
              {holder.fullName}
              {holder.representative && <span className="text-ink-muted"> (người đại diện)</span>}
            </li>
          ))}
        </ul>
        <p className="text-ink-muted">
          {settled
            ? 'Đất đã sang tên bên mua.'
            : 'Đất chỉ sang tên khi người ký duyệt của văn phòng đăng ký đất đai duyệt hồ sơ, cùng lúc với việc chi trả tiền.'}
        </p>
      </Section>
    </div>
  );
}
