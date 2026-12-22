import type { DealState } from '@land/domain';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../../api/client.js';
import { type PageName, pathTo } from '../../app/paths.js';
import { formatDateTime, money } from '../../copy/format.js';
import { DEAL_STATE_LABEL } from '../../copy/labels.js';
import { Button } from '../../ui/Button.js';
import { QueryState } from '../../ui/QueryState.js';
import { StatusBadge } from '../../ui/StatusBadge.js';

const PAGE_SIZE = 20;

interface DealListProps {
  /** Only deals in these states; all when omitted. */
  states?: readonly DealState[];
  /** Where each row opens: the tracking page, or a staff page that shows the same deal. */
  target?: Extract<PageName, 'deal' | 'registration'>;
  empty: string;
}

/** Every deal the API lets this person see, newest first, filtered for a staff queue when asked. */
export function DealList({ states, target = 'deal', empty }: DealListProps) {
  const deals = useInfiniteQuery({
    queryKey: ['GET /deals', 'all'],
    queryFn: ({ pageParam }) =>
      api('GET /deals', { query: { limit: PAGE_SIZE, ...(pageParam && { cursor: pageParam }) } }),
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const visible = (data: NonNullable<typeof deals.data>) =>
    data.pages
      .flatMap((page) => page.items)
      .filter((deal) => !states || states.includes(deal.state));
  return (
    <QueryState query={deals} isEmpty={(data) => visible(data).length === 0} empty={empty}>
      {(data) => (
        <div className="space-y-4">
          <ul className="divide-y divide-line-soft">
            {visible(data).map((deal) => (
              <li key={deal.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="space-y-1">
                  <span className="block">
                    <span className="font-mono font-semibold">{deal.landCode}</span> ·{' '}
                    {money(deal.price)}
                  </span>
                  <span className="block text-sm text-ink-muted">
                    Lập lúc {formatDateTime(deal.createdAt)}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    tone={
                      deal.state === 'SETTLED'
                        ? 'ok'
                        : deal.state === 'REFUNDED'
                          ? 'waiting'
                          : deal.state === 'DISPUTED'
                            ? 'warn'
                            : 'info'
                    }
                    label={DEAL_STATE_LABEL[deal.state]}
                  />
                  <Link
                    className="inline-flex min-h-11 items-center font-semibold text-accent underline"
                    to={pathTo(target, { id: deal.id })}
                  >
                    Mở
                  </Link>
                </span>
              </li>
            ))}
          </ul>
          {deals.hasNextPage && (
            <Button
              variant="secondary"
              busy={deals.isFetchingNextPage}
              onClick={() => void deals.fetchNextPage()}
            >
              Xem thêm
            </Button>
          )}
        </div>
      )}
    </QueryState>
  );
}
