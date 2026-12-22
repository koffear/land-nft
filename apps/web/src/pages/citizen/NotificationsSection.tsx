import { useApiMutation, useApiQuery } from '../../api/queries.js';
import type { Notification } from '../../api/responses.js';
import { formatDateTime, money } from '../../copy/format.js';
import { Button } from '../../ui/Button.js';
import { Section } from '../../ui/layout.js';
import { QueryState } from '../../ui/QueryState.js';

const TEXT: Record<string, (payload: Notification['payload']) => string> = {
  DEAL_CANCEL_VOTED: (payload) =>
    `Bên kia đề nghị hủy giao dịch, trả bên bán ${money(payload.sellerShare ?? '0')} tiền cọc. Vào trang giao dịch để đồng ý hoặc bỏ qua.`,
};

export function NotificationsSection() {
  const list = useApiQuery('GET /notifications');
  const read = useApiMutation('POST /notifications/:id/read');
  return (
    <Section title="Thông báo">
      <QueryState
        query={list}
        isEmpty={(page) => page.items.length === 0}
        empty="Không có thông báo mới."
      >
        {(page) => (
          <ul className="divide-y divide-line-soft">
            {page.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className={item.readAt ? 'text-ink-muted' : 'font-medium'}>
                  {formatDateTime(item.createdAt)} ·{' '}
                  {TEXT[item.template]?.(item.payload) ?? item.template}
                </span>
                {!item.readAt && (
                  <Button
                    variant="secondary"
                    busy={read.isPending}
                    onClick={() => {
                      read.mutate({ params: { id: item.id } });
                    }}
                  >
                    Đánh dấu đã đọc
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </Section>
  );
}
