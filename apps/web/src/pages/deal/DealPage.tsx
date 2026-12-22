import { useParams } from 'react-router';
import { useApiQuery } from '../../api/queries.js';
import type { DealView } from '../../api/responses.js';
import { Guard } from '../../app/Guard.js';
import { formatDateTime, money } from '../../copy/format.js';
import { DEAL_STATE_LABEL, OBLIGATION_LABEL, PARTY_ROLE_LABEL } from '../../copy/labels.js';
import { Alert } from '../../ui/Alert.js';
import { DocumentLink } from '../../ui/DocumentLink.js';
import { Facts, PageHeader, Section, TechnicalDetails } from '../../ui/layout.js';
import { QueryState } from '../../ui/QueryState.js';
import { StatusBadge } from '../../ui/StatusBadge.js';
import { DealProgress } from './DealProgress.js';
import { MoneyAndLand } from './MoneyAndLand.js';
import { NextSteps } from './NextSteps.js';

const REFRESH_MS = 5_000;

function Parties({ deal }: { deal: DealView }) {
  return (
    <Section title="Các bên">
      <Facts
        items={deal.parties.map((party) => [
          PARTY_ROLE_LABEL[party.role] ?? party.role,
          <>
            {party.fullName}
            {party.mustConsent && (
              <span className="block text-sm text-ink-muted">
                {party.consentedAt
                  ? `Đã đồng ý lúc ${formatDateTime(party.consentedAt)}`
                  : 'Chưa đồng ý'}
              </span>
            )}
          </>,
        ])}
      />
    </Section>
  );
}

function Obligations({ deal }: { deal: DealView }) {
  if (deal.taxNotices.length === 0) return null;
  return (
    <Section title="Thuế và lệ phí">
      <Facts
        items={deal.taxNotices.map((notice) => [
          `${OBLIGATION_LABEL[notice.obligation] ?? notice.obligation} (${notice.payerRole === 'SELLER' ? 'bên bán' : 'bên mua'})`,
          <>
            {money(notice.amount)}
            <span className="block text-sm text-ink-muted">
              {notice.noticeNo ? `Theo thông báo số ${notice.noticeNo}` : 'Chưa có thông báo'}
              {notice.estimate && ` · ước tính trước đó ${money(notice.estimate)}`}
              {notice.exemptionReason && ` · miễn: ${notice.exemptionReason}`}
              {notice.paidAt
                ? ` · đã nộp lúc ${formatDateTime(notice.paidAt)}`
                : notice.dueDate
                  ? ` · hạn ${formatDateTime(notice.dueDate)}`
                  : ''}
            </span>
          </>,
        ])}
      />
    </Section>
  );
}

/** The papers behind each step, for the parties and the staff handling the deal. */
function Papers({ deal }: { deal: DealView }) {
  const papers: (readonly [string, string])[] = [
    ['Thỏa thuận đặt cọc', deal.termsDocId],
    ...deal.notarizations.map(
      (item) =>
        [
          `${item.kind === 'CANCELLATION' ? 'Văn bản hủy hợp đồng' : 'Hợp đồng đã công chứng'} số ${item.notarialNo}`,
          item.documentId,
        ] as const,
    ),
    ...deal.taxNotices.flatMap((notice) =>
      notice.documentId && notice.noticeNo
        ? [[`Thông báo thuế số ${notice.noticeNo}`, notice.documentId] as const]
        : [],
    ),
  ];
  return (
    <Section title="Giấy tờ">
      <Facts items={papers.map(([label, id]) => [label, <DocumentLink id={id} name={label} />])} />
    </Section>
  );
}

function Tracker({ deal }: { deal: DealView }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge
          tone={deal.state === 'SETTLED' ? 'ok' : deal.state === 'DISPUTED' ? 'warn' : 'info'}
          label={DEAL_STATE_LABEL[deal.state]}
        />
        <span className="text-ink-muted">
          Thửa <span className="font-mono">{deal.parcel?.landCode ?? '—'}</span> · giá{' '}
          {money(deal.price)} · cọc {money(deal.deposit)}
        </span>
      </div>
      {deal.warnings.length > 0 && (
        <Alert
          tone="warn"
          title="Thửa đất có thông tin cần lưu ý. Bên mua phải xác nhận đã đọc trước khi đặt cọc."
        />
      )}
      <MoneyAndLand deal={deal} />
      <NextSteps deal={deal} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Tiến trình">
          <DealProgress deal={deal} />
          <p className="text-sm text-ink-muted">
            Hạn nộp đủ tiền {formatDateTime(deal.fundBy)} · hạn công chứng{' '}
            {formatDateTime(deal.notarizeBy)}
          </p>
        </Section>
        <Parties deal={deal} />
      </div>
      <Obligations deal={deal} />
      <Papers deal={deal} />
      <TechnicalDetails>
        <Facts
          items={[
            ['Mã giao dịch trên hệ thống ký quỹ', deal.onchainDealId ?? 'Chưa tạo'],
            ...deal.transitions.map((item, index): [string, string] => [
              `${index + 1}. ${DEAL_STATE_LABEL[item.to]} · ${formatDateTime(item.at)}`,
              item.txHash ?? '—',
            ]),
          ]}
        />
      </TechnicalDetails>
    </div>
  );
}

export function DealTracker({ id }: { id: string }) {
  const deal = useApiQuery('GET /deals/:id', { params: { id } }, { refetchInterval: REFRESH_MS });
  return <QueryState query={deal}>{(data) => <Tracker deal={data} />}</QueryState>;
}

export function DealPage() {
  const { id = '' } = useParams();
  return (
    <>
      <PageHeader title="Theo dõi giao dịch">
        Tiền đang ở đâu, đất thuộc về ai, và bạn cần làm gì tiếp theo.
      </PageHeader>
      <Guard>
        <DealTracker id={id} />
      </Guard>
    </>
  );
}
