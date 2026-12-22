import type { ReactElement } from 'react';
import { createBrowserRouter, Link } from 'react-router';
import { AdminPage } from '../pages/admin/AdminPage.js';
import { AuditPage } from '../pages/admin/AuditPage.js';
import { AccountDataPage } from '../pages/citizen/AccountDataPage.js';
import { AccountPage } from '../pages/citizen/AccountPage.js';
import { MyParcelPage } from '../pages/citizen/MyParcelPage.js';
import { MyParcelsPage } from '../pages/citizen/MyParcelsPage.js';
import { DealPage } from '../pages/deal/DealPage.js';
import { DealsPage } from '../pages/deal/DealsPage.js';
import { NewDealPage } from '../pages/deal/NewDealPage.js';
import { HomePage } from '../pages/public/HomePage.js';
import { LoginPage } from '../pages/public/LoginPage.js';
import { ParcelPage } from '../pages/public/ParcelPage.js';
import { SharePage } from '../pages/public/SharePage.js';
import { ChangePage } from '../pages/staff/ChangePage.js';
import { ChangesPage } from '../pages/staff/ChangesPage.js';
import { IdentitiesPage } from '../pages/staff/IdentitiesPage.js';
import {
  ArbitrationPage,
  BankPage,
  NotaryPage,
  RegistrationPage,
  RegistrationsPage,
  TaxPage,
} from '../pages/staff/QueuePages.js';
import { RestrictionsPage } from '../pages/staff/RestrictionsPage.js';
import { PageHeader } from '../ui/layout.js';
import { Layout } from './Layout.js';
import { type PageName, PATHS, pathTo } from './paths.js';

/** One element per page name: a page missing here fails the type check, which is half of W09. */
const PAGES: Record<PageName, () => ReactElement> = {
  home: HomePage,
  parcel: ParcelPage,
  share: SharePage,
  login: LoginPage,
  account: AccountPage,
  accountData: AccountDataPage,
  myParcels: MyParcelsPage,
  myParcel: MyParcelPage,
  deals: DealsPage,
  newDeal: NewDealPage,
  deal: DealPage,
  identities: IdentitiesPage,
  changes: ChangesPage,
  change: ChangePage,
  registrations: RegistrationsPage,
  registration: RegistrationPage,
  restrictions: RestrictionsPage,
  notary: NotaryPage,
  tax: TaxPage,
  bank: BankPage,
  arbitration: ArbitrationPage,
  admin: AdminPage,
  audit: AuditPage,
};

function NotFound() {
  return (
    <PageHeader title="Không tìm thấy trang">
      Địa chỉ này không có trên cổng.{' '}
      <Link className="font-semibold text-accent underline" to={pathTo('home')}>
        Về trang tra cứu
      </Link>
    </PageHeader>
  );
}

export const routes = [
  {
    element: <Layout />,
    children: [
      ...Object.entries(PAGES).map(([name, Page]) => ({
        path: PATHS[name as PageName],
        element: <Page />,
      })),
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
