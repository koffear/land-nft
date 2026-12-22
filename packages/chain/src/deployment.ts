import { type Address, getAddress, isAddress } from 'viem';

export const CONTRACT_NAMES = [
  'IdentityRegistry',
  'LandRegistry',
  'VNDSettlementToken',
  'LandEscrow',
] as const;

export type DeployedContract = (typeof CONTRACT_NAMES)[number];

/** Written by contracts/scripts/deploy.ts to packages/chain/src/deployments/<chainId>.json. */
export interface Deployment {
  chainId: number;
  /** Block before the first deployment transaction; the indexer starts after it. */
  startBlock: bigint;
  contracts: Record<DeployedContract, Address>;
}

function field(record: object, key: string): unknown {
  return new Map<string, unknown>(Object.entries(record)).get(key);
}

export function parseDeployment(json: unknown, source: string): Deployment {
  if (typeof json !== 'object' || json === null) throw new Error(`${source}: phải là object`);
  const chainId = field(json, 'chainId');
  const startBlock = field(json, 'startBlock');
  const contracts = field(json, 'contracts');
  if (typeof chainId !== 'number' || typeof startBlock !== 'string') {
    throw new Error(`${source}: thiếu chainId hoặc startBlock`);
  }
  if (typeof contracts !== 'object' || contracts === null)
    throw new Error(`${source}: thiếu contracts`);
  const addresses = {} as Record<DeployedContract, Address>;
  for (const name of CONTRACT_NAMES) {
    const value = field(contracts, name);
    if (typeof value !== 'string' || !isAddress(value)) {
      throw new Error(`${source}: địa chỉ ${name} không hợp lệ`);
    }
    addresses[name] = getAddress(value);
  }
  return { chainId, startBlock: BigInt(startBlock), contracts: addresses };
}

export function serializeDeployment(deployment: Deployment): string {
  return `${JSON.stringify({ ...deployment, startBlock: deployment.startBlock.toString() }, null, 2)}\n`;
}
