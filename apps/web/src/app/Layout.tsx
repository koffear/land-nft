import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useSession, loginUrl } from '../session/session.js';
import { NoticeArea } from '../ui/Notice.js';
import { WalletPanel } from '../wallet/WalletPanel.js';
import { CITIZEN_NAV, STAFF_NAV } from './nav.js';
import { pathTo } from './paths.js';

const DISCLAIMER = 'Bản mô phỏng học thuật. Không có giá trị pháp lý.';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 items-center rounded-md px-3 font-medium ${isActive ? 'bg-accent-soft text-accent-strong underline underline-offset-4' : 'text-ink hover:bg-page'}`;

function Navigation() {
  const session = useSession();
  if (session.status !== 'signed-in') return null;
  const items = [
    ...CITIZEN_NAV.filter(() => session.me.party !== null),
    ...STAFF_NAV.filter((item) => item.roles.some(session.has)),
  ];
  return (
    <nav aria-label="Chức năng" className="border-t border-line-soft">
      <ul className="mx-auto flex max-w-6xl flex-wrap gap-1 px-4 py-2">
        {items.map((item) => (
          <li key={item.page}>
            <NavLink to={pathTo(item.page)} className={navClass}>
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function AccountLink() {
  const session = useSession();
  const location = useLocation();
  if (session.status === 'signed-in') {
    return (
      <Link
        to={pathTo('account')}
        className="inline-flex min-h-11 items-center rounded-md px-3 font-medium hover:bg-page"
      >
        {session.me.displayName}
      </Link>
    );
  }
  return (
    <a
      href={loginUrl(location.pathname)}
      className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 font-semibold text-white hover:bg-accent-strong"
    >
      Đăng nhập
    </a>
  );
}

export function Layout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#noi-dung"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:rounded focus:bg-surface focus:p-2"
      >
        Bỏ qua đến nội dung chính
      </a>
      <p className="bg-ink px-4 py-1.5 text-center text-sm text-white">{DISCLAIMER}</p>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link to={pathTo('home')} className="text-lg font-bold text-ink">
            Cổng giao dịch đất đai
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <WalletPanel />
            <AccountLink />
          </div>
        </div>
        <Navigation />
      </header>
      <main id="noi-dung" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">
        <NoticeArea />
        <Outlet />
      </main>
      <footer className="border-t border-line bg-surface px-4 py-4 text-center text-sm text-ink-muted">
        {DISCLAIMER} Tên người, mã thửa và số tiền trong bản này đều là dữ liệu mẫu.
      </footer>
    </div>
  );
}
