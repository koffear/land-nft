import type { RoleCode } from '@land/domain';
import type { PageName } from './paths.js';

interface NavItem {
  page: PageName;
  label: string;
  /** Shown to anyone signed in when empty, otherwise to holders of one of these roles. */
  roles: readonly RoleCode[];
}

export const CITIZEN_NAV: readonly NavItem[] = [
  { page: 'myParcels', label: 'Đất của tôi', roles: [] },
  { page: 'deals', label: 'Giao dịch', roles: [] },
];

export const STAFF_NAV: readonly NavItem[] = [
  { page: 'identities', label: 'Định danh', roles: ['LAND_OFFICER'] },
  { page: 'changes', label: 'Hồ sơ biến động', roles: ['LAND_OFFICER', 'LAND_APPROVER'] },
  { page: 'registrations', label: 'Đăng ký sang tên', roles: ['LAND_OFFICER', 'LAND_APPROVER'] },
  { page: 'restrictions', label: 'Hạn chế', roles: ['ENFORCER'] },
  { page: 'notary', label: 'Công chứng', roles: ['NOTARY'] },
  { page: 'tax', label: 'Thuế', roles: ['TAX_OFFICER'] },
  { page: 'bank', label: 'Ngân hàng', roles: ['BANK_OPS'] },
  { page: 'arbitration', label: 'Trọng tài', roles: ['ARBITER'] },
  { page: 'admin', label: 'Quản trị', roles: ['SYSTEM_ADMIN'] },
  { page: 'audit', label: 'Kiểm toán', roles: ['AUDITOR'] },
];
