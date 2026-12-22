import { ROLES } from '@land/domain';
import { Link, useNavigate } from 'react-router';
import { useApiMutation } from '../../api/queries.js';
import { Guard } from '../../app/Guard.js';
import { pathTo } from '../../app/paths.js';
import { formatDate } from '../../copy/format.js';
import { useSession } from '../../session/session.js';
import { Button } from '../../ui/Button.js';
import { Facts, PageHeader, Section } from '../../ui/layout.js';
import { StatusBadge } from '../../ui/StatusBadge.js';
import { NotificationsSection } from './NotificationsSection.js';
import { RecoverySection } from './RecoverySection.js';
import { WalletBinding } from './WalletBinding.js';

function AccountView() {
  const session = useSession();
  const navigate = useNavigate();
  const logout = useApiMutation('POST /auth/logout');
  if (session.status !== 'signed-in') return null;
  const { me } = session;
  return (
    <div className="space-y-6">
      <Section
        title="Phiên đăng nhập"
        actions={
          <Button
            variant="secondary"
            busy={logout.isPending}
            onClick={() => {
              logout.mutate({}, { onSuccess: () => void navigate(pathTo('home')) });
            }}
          >
            Đăng xuất
          </Button>
        }
      >
        <Facts
          items={[
            ['Họ và tên', me.displayName],
            ...(me.party
              ? ([
                  [
                    'Định danh trên hệ thống',
                    me.party.verifiedUntil
                      ? `Còn hiệu lực đến ${formatDate(me.party.verifiedUntil)}`
                      : 'Chưa định danh',
                  ],
                ] as const)
              : []),
            ...(me.roles.length > 0
              ? ([
                  [
                    'Vai trò',
                    me.roles
                      .map((item) => `${ROLES[item.role].description} (${item.organizationName})`)
                      .join('; '),
                  ],
                ] as const)
              : []),
          ]}
        />
        <Link className="font-semibold text-accent underline" to={pathTo('accountData')}>
          Dữ liệu cá nhân và các đồng ý đã cho
        </Link>
      </Section>
      <Section title="Ví">
        {me.wallets.length > 0 && (
          <ul className="divide-y divide-line-soft">
            {me.wallets.map((wallet) => (
              <li
                key={wallet.address}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span className="font-mono break-all">{wallet.address}</span>
                <StatusBadge
                  tone={wallet.onChain ? 'ok' : 'waiting'}
                  label={wallet.onChain ? 'Đã định danh trên hệ thống' : 'Chờ cán bộ định danh'}
                />
              </li>
            ))}
          </ul>
        )}
        <WalletBinding me={me} />
      </Section>
      <NotificationsSection />
      {me.party && <RecoverySection />}
    </div>
  );
}

export function AccountPage() {
  return (
    <>
      <PageHeader title="Tài khoản" />
      <Guard>
        <AccountView />
      </Guard>
    </>
  );
}
