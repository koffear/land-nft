import { api } from '../../api/client.js';
import { useApiQuery } from '../../api/queries.js';
import type { PendingIdentity, Recovery } from '../../api/responses.js';
import { Guard } from '../../app/Guard.js';
import { formatDateTime } from '../../copy/format.js';
import { Facts, PageHeader, Section } from '../../ui/layout.js';
import { QueryState } from '../../ui/QueryState.js';
import { StatusBadge } from '../../ui/StatusBadge.js';
import { TxButton } from '../../wallet/TxButton.js';
import { shortAddress } from '../../wallet/WalletPanel.js';

function PendingItem({ item }: { item: PendingIdentity }) {
  const ready = item.checks.every((check) => check.passed);
  return (
    <li className="space-y-3 py-4">
      <p className="font-semibold">
        {item.fullName}{' '}
        <span className="font-normal text-ink-muted">· ví {shortAddress(item.wallet)}</span>
      </p>
      <ul className="space-y-1">
        {item.checks.map((check) => (
          <li key={check.rule}>
            <StatusBadge
              tone={check.passed ? 'ok' : 'danger'}
              label={check.passed ? 'Đạt' : 'Chưa đạt'}
            />{' '}
            {check.reason}
          </li>
        ))}
      </ul>
      <TxButton
        label="Ghi nhận định danh"
        disabled={!ready}
        summary={{
          what: `Ghi nhận ví của ${item.fullName} là ví đã định danh`,
          consequence: 'Người này được nhận và chuyển đất, đặt cọc bằng ví này.',
          reversible: false,
        }}
        prepare={() => api('POST /identities/:id/register-tx', { params: { id: item.partyId } })}
      />
    </li>
  );
}

const RECOVERY_TONE = {
  WAITING: 'waiting',
  READY: 'info',
  OBJECTED: 'danger',
  DONE: 'ok',
} as const;
const RECOVERY_LABEL = {
  WAITING: 'Đang trong thời gian chờ phản đối',
  READY: 'Hết thời gian chờ, có thể xác nhận',
  OBJECTED: 'Bị phản đối',
  DONE: 'Đã khôi phục',
} as const;

function RecoveryItem({ item }: { item: Recovery }) {
  return (
    <li className="space-y-3 py-4">
      <StatusBadge tone={RECOVERY_TONE[item.status]} label={RECOVERY_LABEL[item.status]} />
      <Facts
        items={[
          ['Người yêu cầu', item.fullName],
          ['Ví mới', <span className="font-mono">{item.newWallet}</span>],
          ['Gửi lúc', formatDateTime(item.createdAt)],
          ['Hết thời gian chờ', formatDateTime(item.waitUntil)],
        ]}
      />
      {item.status === 'READY' && (
        <TxButton
          label="Xác nhận khôi phục ví"
          summary={{
            what: `Chuyển đất và quyền của ${item.fullName} sang ví mới`,
            consequence: 'Ví cũ không dùng được nữa cho các thửa đất này.',
            reversible: false,
          }}
          prepare={() =>
            api('POST /wallets/recovery/:id/advance', {
              params: { id: item.id },
              body: { action: 'CONFIRM' },
            })
          }
        />
      )}
    </li>
  );
}

export function IdentitiesPage() {
  const pending = useApiQuery('GET /identities/pending');
  const recoveries = useApiQuery('GET /wallets/recoveries');
  return (
    <>
      <PageHeader title="Định danh và khôi phục ví">
        Kiểm tra hồ sơ VNeID trước khi ghi nhận ví; xác nhận khôi phục ví khi hết thời gian chờ phản
        đối.
      </PageHeader>
      <Guard roles={['LAND_OFFICER']}>
        <div className="space-y-6">
          <Section title="Chờ ghi nhận định danh">
            <QueryState
              query={pending}
              isEmpty={(items) => items.length === 0}
              empty="Không có hồ sơ nào đang chờ."
            >
              {(items) => (
                <ul className="divide-y divide-line-soft">
                  {items.map((item) => (
                    <PendingItem key={item.partyId} item={item} />
                  ))}
                </ul>
              )}
            </QueryState>
          </Section>
          <Section title="Yêu cầu khôi phục ví">
            <QueryState
              query={recoveries}
              isEmpty={(items) => items.length === 0}
              empty="Không có yêu cầu khôi phục nào."
            >
              {(items) => (
                <ul className="divide-y divide-line-soft">
                  {items.map((item) => (
                    <RecoveryItem key={item.id} item={item} />
                  ))}
                </ul>
              )}
            </QueryState>
          </Section>
        </div>
      </Guard>
    </>
  );
}
