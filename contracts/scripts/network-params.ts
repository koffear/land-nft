import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { LOCAL_ACCOUNT_INDEX, LOCAL_CHAIN_ID } from '@land/chain';
import { type Address, isAddress } from 'viem';
import type { RoleAssignments } from './deployment.js';

export interface NetworkParams {
  treasury: Address;
  roles: RoleAssignments;
}

export interface DeploymentRecord {
  chainId: number;
  startBlock: string;
  contracts: {
    IdentityRegistry: Address;
    LandRegistry: Address;
    VNDSettlementToken: Address;
    LandEscrow: Address;
  };
}

const ROLE_KEYS: readonly (keyof RoleAssignments)[] = [
  'identityOfficers',
  'landOfficers',
  'landApprovers',
  'notaries',
  'taxOfficers',
  'escrowBanks',
  'restrictionAuthorities',
  'arbiters',
];

const deploymentsDir = new URL('../../packages/chain/src/deployments/', import.meta.url);

function deploymentFile(chainId: number): URL {
  return new URL(`${chainId}.json`, deploymentsDir);
}

export function writeDeployment(record: DeploymentRecord): URL {
  const file = deploymentFile(record.chainId);
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
  return file;
}

export function readDeployment(chainId: number): DeploymentRecord {
  const file = deploymentFile(chainId);
  if (!existsSync(file)) {
    throw new Error(`Chưa triển khai trên chain ${chainId}. Chạy scripts/deploy.ts trước.`);
  }
  const json: unknown = JSON.parse(readFileSync(file, 'utf8'));
  const where = `deployments/${chainId}.json`;
  if (
    typeof json !== 'object' ||
    json === null ||
    !('contracts' in json) ||
    !('startBlock' in json)
  ) {
    throw new Error(`${where}: thiếu "contracts" hoặc "startBlock"`);
  }
  const contracts = json.contracts;
  if (typeof contracts !== 'object' || contracts === null)
    throw new Error(`${where}: sai cấu trúc`);
  const addresses = new Map<string, unknown>(Object.entries(contracts));
  const address = (name: keyof DeploymentRecord['contracts']) =>
    requireAddress(addresses.get(name), `${where}: ${name}`);
  return {
    chainId,
    startBlock: String(json.startBlock),
    contracts: {
      IdentityRegistry: address('IdentityRegistry'),
      LandRegistry: address('LandRegistry'),
      VNDSettlementToken: address('VNDSettlementToken'),
      LandEscrow: address('LandEscrow'),
    },
  };
}

/** Local chain: Hardhat accounts by index. LAND_OFFICER also registers identities (DECISIONS D07). */
export function localNetworkParams(accounts: readonly Address[]): NetworkParams {
  const at = (index: number): Address => {
    const account = accounts[index];
    if (account === undefined) throw new Error(`Thiếu tài khoản Hardhat số ${index}`);
    return account;
  };
  const i = LOCAL_ACCOUNT_INDEX;
  return {
    treasury: at(i.treasury),
    roles: {
      identityOfficers: [at(i.landOfficer)],
      landOfficers: [at(i.landOfficer)],
      landApprovers: [at(i.landApprover)],
      notaries: [at(i.notary)],
      taxOfficers: [at(i.taxOfficer)],
      escrowBanks: [at(i.escrowBank)],
      restrictionAuthorities: [at(i.restrictionAuthority)],
      arbiters: [at(i.arbiter)],
    },
  };
}

function requireAddress(value: unknown, where: string): Address {
  if (typeof value !== 'string' || !isAddress(value)) {
    throw new Error(`${where}: địa chỉ không hợp lệ`);
  }
  return value;
}

/** Public test network: role holders come from a reviewed file contracts/networks/<chainId>.json. */
export function parseNetworkParams(json: unknown, source: string): NetworkParams {
  if (typeof json !== 'object' || json === null || !('roles' in json) || !('treasury' in json)) {
    throw new Error(`${source}: cần hai khóa "treasury" và "roles"`);
  }
  const roles = json.roles;
  if (typeof roles !== 'object' || roles === null)
    throw new Error(`${source}: "roles" phải là object`);
  const rolesRecord = new Map<string, unknown>(Object.entries(roles));
  const parsed = {} as RoleAssignments;
  for (const key of ROLE_KEYS) {
    const list = rolesRecord.get(key);
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error(`${source}: "roles.${key}" phải là danh sách địa chỉ, không được trống`);
    }
    parsed[key] = list.map((entry: unknown) => requireAddress(entry, `${source}: roles.${key}`));
  }
  return { treasury: requireAddress(json.treasury, `${source}: treasury`), roles: parsed };
}

export function networkParams(chainId: number, accounts: readonly Address[]): NetworkParams {
  if (chainId === LOCAL_CHAIN_ID) return localNetworkParams(accounts);
  const file = new URL(`../networks/${chainId}.json`, import.meta.url);
  if (!existsSync(file)) {
    throw new Error(`Thiếu contracts/networks/${chainId}.json (treasury và người giữ vai trò).`);
  }
  return parseNetworkParams(JSON.parse(readFileSync(file, 'utf8')), `networks/${chainId}.json`);
}
