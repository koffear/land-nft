import { LOCAL_ACCOUNT_INDEX, type LocalActor } from '@land/chain';
import { createDatabase } from '@land/db';
import type { RoleCode } from '@land/domain';
import { ApiClient, bindWallet, createSigner, gatewayCall, login } from './client.js';

export const ORGANIZATIONS = {
  landOffice: { kind: 'LAND_OFFICE', name: 'Văn phòng đăng ký đất đai Mẫu' },
  notary: { kind: 'NOTARY', name: 'Văn phòng công chứng Mẫu' },
  tax: { kind: 'TAX', name: 'Chi cục thuế Mẫu' },
  escrowBank: { kind: 'BANK', name: 'Ngân hàng Ký quỹ Mẫu' },
  mortgageBank: { kind: 'BANK', name: 'Ngân hàng Thế chấp Mẫu' },
  enforcement: { kind: 'COURT_ENFORCEMENT', name: 'Chi cục thi hành án Mẫu' },
  arbitration: { kind: 'ARBITRATION', name: 'Trung tâm trọng tài Mẫu' },
  operator: { kind: 'OPERATOR', name: 'Đơn vị vận hành Mẫu' },
} as const;

type OrgKey = keyof typeof ORGANIZATIONS;

/** Sample VNeID person, roles held, and the Hardhat account that signs for them on chain. */
export const STAFF: Record<
  string,
  { roles: readonly RoleCode[]; org: OrgKey; actor?: LocalActor }
> = {
  // Also an approver in the same office, so the self-approval checks have someone to stop.
  'land-officer': {
    roles: ['LAND_OFFICER', 'LAND_APPROVER'],
    org: 'landOffice',
    actor: 'landOfficer',
  },
  'land-approver': { roles: ['LAND_APPROVER'], org: 'landOffice', actor: 'landApprover' },
  notary: { roles: ['NOTARY'], org: 'notary', actor: 'notary' },
  'tax-officer': { roles: ['TAX_OFFICER'], org: 'tax', actor: 'taxOfficer' },
  'escrow-bank': { roles: ['BANK_OPS'], org: 'escrowBank', actor: 'escrowBank' },
  'mortgage-bank': { roles: ['BANK_OPS'], org: 'mortgageBank', actor: 'mortgageBank' },
  enforcer: { roles: ['ENFORCER'], org: 'enforcement', actor: 'restrictionAuthority' },
  arbiter: { roles: ['ARBITER'], org: 'arbitration', actor: 'arbiter' },
  admin: { roles: ['SYSTEM_ADMIN'], org: 'operator' },
  auditor: { roles: ['AUDITOR'], org: 'operator' },
};

/** Money each sample citizen has at the mock bank before the tests start. */
const OPENING_BALANCE = '20000000000';
const CITIZEN_ACCOUNTS: readonly LocalActor[] = ['seller', 'coHolder', 'buyer'];
/** Spare Hardhat accounts for people the deployment does not name (heir, replacement wallets). */
export const SPARE_ACCOUNT = { heir: 13, recovery: 14 } as const;

export interface World {
  organizations: Record<OrgKey, string>;
  staff: Record<string, { userId: string; cookies: [string, string][] }>;
}

export async function buildWorld(stack: {
  apiUrl: string;
  gatewayUrl: string;
  databaseUrl: string;
  rpcUrl: string;
  hmacSecret: string;
}): Promise<World> {
  const db = createDatabase(stack.databaseUrl);
  const signer = createSigner(stack.rpcUrl);
  const accounts = await signer.accounts();
  const account = (index: number) => {
    const address = accounts[index];
    if (!address) throw new Error(`Thiếu tài khoản Hardhat ${index}`);
    return address;
  };
  try {
    const organizations = {} as Record<OrgKey, string>;
    for (const [key, org] of Object.entries(ORGANIZATIONS) as [
      OrgKey,
      (typeof ORGANIZATIONS)[OrgKey],
    ][]) {
      organizations[key] = (
        await db.insertInto('organizations').values(org).returning('id').executeTakeFirstOrThrow()
      ).id;
    }
    const staff: World['staff'] = {};
    for (const [person, spec] of Object.entries(STAFF)) {
      const client: ApiClient = await login(stack.apiUrl, person);
      const { userId } = await client.ok<{ userId: string }>('GET /me');
      await db
        .insertInto('staff_assignments')
        .values(
          spec.roles.map((role) => ({
            user_id: userId,
            organization_id: organizations[spec.org],
            role_code: role,
          })),
        )
        .execute();
      if (spec.actor)
        await bindWallet(
          client,
          signer,
          account(LOCAL_ACCOUNT_INDEX[spec.actor]),
          'STAFF',
          spec.roles[0],
        );
      staff[person] = { userId, cookies: [...client.cookies] };
    }
    for (const actor of CITIZEN_ACCOUNTS)
      await openBankAccount(stack, account(LOCAL_ACCOUNT_INDEX[actor]));
    await openBankAccount(stack, account(SPARE_ACCOUNT.heir));
    return { organizations, staff };
  } finally {
    await db.destroy();
  }
}

async function openBankAccount(
  stack: { gatewayUrl: string; hmacSecret: string },
  address: string,
): Promise<void> {
  const response = await gatewayCall(stack.gatewayUrl, stack.hmacSecret, '/bank/accounts', {
    account: address,
    available: OPENING_BALANCE,
  });
  if (!response.ok) throw new Error(`Không mở được tài khoản ngân hàng mẫu: ${response.status}`);
}
