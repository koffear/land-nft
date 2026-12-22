import { useState } from 'react';
import { useParams } from 'react-router';
import { api } from '../../api/client.js';
import { useApiQuery } from '../../api/queries.js';
import type { ChangeRequest } from '../../api/responses.js';
import { Guard } from '../../app/Guard.js';
import { formatDateTime } from '../../copy/format.js';
import { CHANGE_KIND_LABEL, CHANGE_STATUS_LABEL } from '../../copy/labels.js';
import { useSession } from '../../session/session.js';
import { Alert } from '../../ui/Alert.js';
import { DocumentInput } from '../../ui/DocumentInput.js';
import { Facts, PageHeader, Section } from '../../ui/layout.js';
import { QueryState } from '../../ui/QueryState.js';
import { TxButton } from '../../wallet/TxButton.js';

function Decision({ change }: { change: ChangeRequest }) {
  const [reason, setReason] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <TxButton
        label="Ký duyệt"
        summary={{
          what: `Duyệt hồ sơ ${CHANGE_KIND_LABEL[change.kind] ?? change.kind} thửa ${change.land_code ?? ''}`,
          consequence: 'Bản ghi trên hệ thống được cập nhật theo hồ sơ.',
          reversible: false,
        }}
        prepare={() =>
          api('POST /change-requests/:id/decision-tx', {
            params: { id: change.id },
            body: { decision: 'APPROVE' },
          })
        }
      />
      <DocumentInput
        label="Văn bản nêu lý do từ chối"
        kind="REJECTION_REASON"
        onChange={setReason}
      />
      <TxButton
        label="Từ chối"
        variant="danger"
        disabled={!reason}
        summary={{
          what: 'Từ chối hồ sơ',
          consequence: 'Hồ sơ dừng lại; người soạn phải soạn hồ sơ mới.',
          reversible: false,
        }}
        prepare={() =>
          api('POST /change-requests/:id/decision-tx', {
            params: { id: change.id },
            body: { decision: 'REJECT', reasonDocId: reason ?? '' },
          })
        }
      />
    </div>
  );
}

function ChangeView({ change }: { change: ChangeRequest }) {
  const session = useSession();
  const me = session.status === 'signed-in' ? session : null;
  const isProposer = me?.me.userId === change.proposer_id;
  return (
    <div className="space-y-6">
      <Section title="Hồ sơ">
        <Facts
          items={[
            ['Loại', CHANGE_KIND_LABEL[change.kind] ?? change.kind],
            ['Thửa đất', <span className="font-mono">{change.land_code ?? '—'}</span>],
            ['Trạng thái', CHANGE_STATUS_LABEL[change.status] ?? change.status],
            ['Soạn lúc', formatDateTime(change.created_at)],
          ]}
        />
      </Section>
      <Section title="Việc cần làm">
        {change.status === 'DRAFT' && isProposer && (
          <TxButton
            label="Trình ký duyệt"
            summary={{
              what: 'Trình hồ sơ cho người ký duyệt',
              consequence: 'Một cán bộ khác (không phải bạn) sẽ duyệt hoặc từ chối.',
              reversible: false,
            }}
            prepare={() =>
              api('POST /change-requests/:id/submit-tx', { params: { id: change.id } })
            }
          />
        )}
        {change.status === 'SUBMITTED' && isProposer && (
          <Alert
            tone="warn"
            title="Bạn là người soạn hồ sơ này nên không được tự ký duyệt. Một người ký duyệt khác sẽ xử lý."
          />
        )}
        {change.status === 'SUBMITTED' && !isProposer && me?.has('LAND_APPROVER') && (
          <Decision change={change} />
        )}
        {(change.status === 'ONCHAIN_CONFIRMED' || change.status === 'REJECTED') && (
          <Alert
            tone={change.status === 'REJECTED' ? 'danger' : 'ok'}
            title={`Hồ sơ ${CHANGE_STATUS_LABEL[change.status]?.toLowerCase() ?? ''}.`}
          />
        )}
        {change.status === 'DRAFT' && !isProposer && (
          <Alert tone="waiting" title="Đang chờ người soạn trình ký." />
        )}
      </Section>
    </div>
  );
}

export function ChangePage() {
  const { id = '' } = useParams();
  // shortcut: reads the whole list to find one request, fine for a demo queue; add GET /change-requests/:id when lists grow.
  const changes = useApiQuery('GET /change-requests');
  return (
    <>
      <PageHeader title="Hồ sơ biến động" />
      <Guard roles={['LAND_OFFICER', 'LAND_APPROVER']}>
        <QueryState
          query={changes}
          isEmpty={(items) => !items.some((item) => item.id === id)}
          empty="Không tìm thấy hồ sơ này."
        >
          {(items) => {
            const change = items.find((item) => item.id === id);
            return change && <ChangeView change={change} />;
          }}
        </QueryState>
      </Guard>
    </>
  );
}
