import { useApiQuery } from '../../api/queries.js';
import { Guard } from '../../app/Guard.js';
import { formatDateTime } from '../../copy/format.js';
import { PageHeader, Section } from '../../ui/layout.js';
import { QueryState } from '../../ui/QueryState.js';
import { StatusBadge } from '../../ui/StatusBadge.js';

const LIMIT = { query: { limit: 50 } };

function AuditLogs() {
  const logs = useApiQuery('GET /admin/audit-logs', LIMIT);
  return (
    <QueryState query={logs} isEmpty={(data) => data.items.length === 0} empty="Chưa có nhật ký.">
      {(data) => (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className="py-2 pr-4">Thời điểm</th>
                <th className="py-2 pr-4">Hành động</th>
                <th className="py-2 pr-4">Đối tượng</th>
                <th className="py-2">Mục đích</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((entry) => (
                <tr key={entry.id} className="border-b border-line-soft">
                  <td className="py-2 pr-4 whitespace-nowrap">{formatDateTime(entry.at)}</td>
                  <td className="py-2 pr-4">{entry.action}</td>
                  <td className="py-2 pr-4">{entry.entity}</td>
                  <td className="py-2">{entry.purpose ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </QueryState>
  );
}

function Reconciliations() {
  const rows = useApiQuery('GET /admin/reconciliations', LIMIT);
  return (
    <QueryState
      query={rows}
      isEmpty={(data) => data.items.length === 0}
      empty="Chưa có lần đối soát nào."
    >
      {(data) => (
        <ul className="divide-y divide-line-soft">
          {data.items.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-2 py-2">
              <StatusBadge
                tone={row.matched ? 'ok' : 'danger'}
                label={row.matched ? 'Khớp' : 'Lệch'}
              />
              <span>
                {row.scope} · {formatDateTime(row.checked_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </QueryState>
  );
}

function AmlAlerts() {
  const alerts = useApiQuery('GET /admin/aml-alerts', LIMIT);
  return (
    <QueryState
      query={alerts}
      isEmpty={(data) => data.items.length === 0}
      empty="Không có cảnh báo nào."
    >
      {(data) => (
        <ul className="divide-y divide-line-soft">
          {data.items.map((alert) => (
            <li key={alert.id} className="py-2">
              <StatusBadge tone="warn" label={`Mức ${alert.severity}`} /> {alert.rule_code} ·{' '}
              {alert.status} · {formatDateTime(alert.created_at)}
            </li>
          ))}
        </ul>
      )}
    </QueryState>
  );
}

export function AuditPage() {
  return (
    <>
      <PageHeader title="Kiểm toán">
        Mọi lần xem dữ liệu cá nhân đều được ghi nhật ký kèm mục đích.
      </PageHeader>
      <Guard roles={['AUDITOR']}>
        <div className="space-y-6">
          <Section title="Nhật ký truy cập">
            <AuditLogs />
          </Section>
          <Section title="Đối soát với hệ thống gốc">
            <Reconciliations />
          </Section>
          <Section title="Cảnh báo phòng chống rửa tiền">
            <AmlAlerts />
          </Section>
        </div>
      </Guard>
    </>
  );
}
