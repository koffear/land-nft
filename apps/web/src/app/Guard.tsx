import type { RoleCode } from '@land/domain';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { useSession, loginUrl } from '../session/session.js';
import { Alert } from '../ui/Alert.js';
import { ErrorWithRetry } from '../ui/QueryState.js';

/** Pages for signed-in people; with `roles`, only for holders of one of them. The API checks again. */
export function Guard({
  roles = [],
  children,
}: {
  roles?: readonly RoleCode[];
  children: ReactNode;
}) {
  const session = useSession();
  const location = useLocation();
  if (session.status === 'loading') return <p role="status">Đang kiểm tra phiên đăng nhập…</p>;
  if (session.status === 'error')
    return <ErrorWithRetry error={session.error} retry={session.retry} />;
  if (session.status === 'anonymous') {
    return (
      <Alert tone="info" title="Cần đăng nhập để xem trang này">
        <a className="font-semibold text-accent underline" href={loginUrl(location.pathname)}>
          Đăng nhập bằng VNeID
        </a>
      </Alert>
    );
  }
  if (roles.length > 0 && !roles.some(session.has)) {
    return (
      <Alert tone="warn" title="Trang này dành cho cán bộ được phân công">
        Nếu bạn cần quyền này, liên hệ quản trị hệ thống.
      </Alert>
    );
  }
  return <>{children}</>;
}
