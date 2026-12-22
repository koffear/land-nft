import type { DealStep, DealView } from '../../api/responses.js';
import { formatDateTime } from '../../copy/format.js';
import { PARTY_ROLE_LABEL } from '../../copy/labels.js';
import { Alert } from '../../ui/Alert.js';
import { Section } from '../../ui/layout.js';
import { CitizenAction } from './actions/CitizenActions.js';
import { StaffAction } from './actions/StaffActions.js';

const CITIZEN_ACTORS = new Set(['SELLER', 'BUYER', 'CO_HOLDER', 'CO_BUYER']);

const due = (step: Pick<DealStep, 'deadline'>) =>
  step.deadline ? ` — hạn ${formatDateTime(step.deadline)}` : '';

/** Answer 3: what I must do next and by when; only the steps this viewer can take now are shown. */
export function NextSteps({ deal }: { deal: DealView }) {
  const finished = deal.state === 'SETTLED' || deal.state === 'REFUNDED';
  return (
    <Section title="Tôi cần làm gì tiếp theo">
      {finished && (
        <Alert
          tone="ok"
          title={
            deal.state === 'SETTLED'
              ? 'Giao dịch đã hoàn tất.'
              : 'Giao dịch đã kết thúc và tiền đã được trả lại.'
          }
        />
      )}
      {!finished && deal.nextSteps.length === 0 && (
        <Alert tone="waiting" title="Bạn không có việc gì phải làm lúc này." />
      )}
      <ul className="space-y-6">
        {deal.nextSteps.map((step) => (
          <li
            key={`${step.actor}-${step.action}`}
            className="space-y-3 border-l-4 border-accent pl-4"
          >
            <p className="font-semibold">
              {step.label}
              <span className="font-normal text-ink-muted">{due(step)}</span>
            </p>
            {CITIZEN_ACTORS.has(step.actor) ? (
              <CitizenAction deal={deal} step={step} />
            ) : (
              <StaffAction deal={deal} step={step} />
            )}
          </li>
        ))}
      </ul>
      {deal.waitingFor.length > 0 && (
        <>
          <h3 className="font-semibold">Đang chờ người khác</h3>
          <ul className="list-disc space-y-1 pl-6">
            {deal.waitingFor.map((step) => (
              <li key={`${step.actor}-${step.label}`}>
                {PARTY_ROLE_LABEL[step.actor] ?? step.actor}: {step.label}
                {due(step)}
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}
