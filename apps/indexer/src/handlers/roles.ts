import type { Address, Hex } from 'viem';
import type { Handler } from './context.js';

interface RoleArgs {
  role: Hex;
  account: Address;
  sender: Address;
}

function recordRoleChange(action: 'ROLE_GRANTED' | 'ROLE_REVOKED'): Handler<RoleArgs> {
  return async (context, { role, account, sender }) => {
    await context.trx
      .insertInto('audit_logs')
      .values({
        action,
        entity: 'onchain_role',
        entity_id: role,
        purpose: 'Đồng bộ phân quyền trên chuỗi',
        detail: { account, sender, txHash: context.txHash, logIndex: context.logIndex },
      })
      .execute();
    return undefined;
  };
}

/** Same AccessControl events on IdentityRegistry, LandRegistry, VNDSettlementToken and LandEscrow. */
export const roleHandlers = {
  RoleGranted: recordRoleChange('ROLE_GRANTED'),
  RoleRevoked: recordRoleChange('ROLE_REVOKED'),
  RoleAdminChanged: {
    ignored: 'Chỉ đổi vai trò quản trị của vai trò; không có bảng nào lưu điều này',
  },
};
