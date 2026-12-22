import { generatePath } from 'react-router';

/** Every page of prompt 11.1; links are built from these names only, so W09 can check them. */
export const PATHS = {
  home: '/',
  parcel: '/thua-dat/:code',
  share: '/chia-se/:token',
  login: '/dang-nhap',
  account: '/tai-khoan',
  accountData: '/tai-khoan/du-lieu',
  myParcels: '/dat-cua-toi',
  myParcel: '/dat-cua-toi/:id',
  deals: '/giao-dich',
  newDeal: '/giao-dich/moi',
  deal: '/giao-dich/:id',
  identities: '/can-bo/dinh-danh',
  changes: '/can-bo/ho-so',
  change: '/can-bo/ho-so/:id',
  registrations: '/can-bo/dang-ky',
  registration: '/can-bo/dang-ky/:id',
  restrictions: '/can-bo/han-che',
  notary: '/cong-chung',
  tax: '/thue',
  bank: '/ngan-hang',
  arbitration: '/trong-tai',
  admin: '/quan-tri',
  audit: '/kiem-toan',
} as const;

export type PageName = keyof typeof PATHS;

export const pathTo = <P extends PageName>(
  page: P,
  params?: Parameters<typeof generatePath<(typeof PATHS)[P]>>[1],
) => generatePath(PATHS[page], params);
