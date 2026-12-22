import { inject } from 'vitest';
import { ApiClient, type Citizen, createSigner, registerCitizen } from '@land/devstack';

export const stack = inject('stack');
export const signer = createSigner(stack.rpcUrl);

export const staff = (person: string): ApiClient => {
  const session = stack.world.staff[person];
  if (!session) throw new Error(`Không có cán bộ mẫu ${person}`);
  return new ApiClient(stack.apiUrl, new Map(session.cookies));
};

export const anonymous = () => new ApiClient(stack.apiUrl);

export async function account(index: number): Promise<`0x${string}`> {
  const address = (await signer.accounts())[index];
  if (!address) throw new Error(`Thiếu tài khoản Hardhat ${index}`);
  return address;
}

/** Logs a sample citizen in, binds their wallet and, unless already done, registers them on chain. */
export const citizen = (person: Citizen) => registerCitizen(stack, stack.world, person);
