import type { World } from '@land/devstack';
import type { Address } from 'viem';

export interface E2EStack {
  apiUrl: string;
  rpcUrl: string;
  databaseUrl: string;
  world: World;
  escrow: Address;
  /** Parcel id by land code, from the demo seed. */
  parcels: Record<string, string>;
}

export function e2eStack(): E2EStack {
  const raw = process.env.E2E_STACK;
  if (!raw)
    throw new Error('Thiếu E2E_STACK: chạy bằng pnpm test:e2e để global-setup dựng hệ thống');
  return JSON.parse(raw) as E2EStack;
}
