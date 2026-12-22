import type { DealView } from '../../api/responses.js';
import { formatDateTime } from '../../copy/format.js';
import { DEAL_PATH, DEAL_STATE_LABEL } from '../../copy/labels.js';
import { CheckIcon, ClockIcon } from '../../ui/icons.js';

/** The usual road from created to settled, with the time each step was reached; text and icon, never colour alone. */
export function DealProgress({ deal }: { deal: DealView }) {
  const reachedAt = new Map(deal.transitions.map((item) => [item.to, item.at]));
  const current = DEAL_PATH.indexOf(deal.state);
  return (
    <ol className="space-y-2">
      {DEAL_PATH.map((state, index) => {
        const at = reachedAt.get(state);
        const done = at !== undefined && (current === -1 || index <= current);
        return (
          <li
            key={state}
            className="flex items-start gap-3"
            aria-current={state === deal.state ? 'step' : undefined}
          >
            <span className={done ? 'text-ok' : 'text-ink-muted'}>
              {done ? <CheckIcon /> : <ClockIcon />}
            </span>
            <span>
              <span className={state === deal.state ? 'font-semibold' : ''}>
                {DEAL_STATE_LABEL[state]}
              </span>
              <span className="block text-sm text-ink-muted">
                {done ? `Tới bước này lúc ${formatDateTime(at)}` : 'Chưa tới'}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
