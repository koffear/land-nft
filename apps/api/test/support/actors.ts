import { LOCAL_ACCOUNT_INDEX } from '@land/chain';
import { inject } from 'vitest';
import {
  ApiClient,
  SPARE_ACCOUNT,
  bindWallet,
  createSigner,
  login,
  signAndIndex,
} from '@land/devstack';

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

const CITIZEN_ACCOUNT = {
  seller: LOCAL_ACCOUNT_INDEX.seller,
  'co-holder': LOCAL_ACCOUNT_INDEX.coHolder,
  buyer: LOCAL_ACCOUNT_INDEX.buyer,
  heir: SPARE_ACCOUNT.heir,
} as const;

/** Logs a sample citizen in, binds their wallet and, unless already done, registers them on chain. */
export async function citizen(
  person: keyof typeof CITIZEN_ACCOUNT,
): Promise<{ client: ApiClient; wallet: `0x${string}`; partyId: string }> {
  const client = await login(stack.apiUrl, person);
  const wallet = await account(CITIZEN_ACCOUNT[person]);
  await bindWallet(client, signer, wallet, 'PERSONAL');
  const me = await client.ok<{ party: { id: string }; wallets: { onChain: boolean }[] }>('GET /me');
  if (!me.wallets.some((item) => item.onChain)) {
    const officer = staff('land-officer');
    await signAndIndex(
      officer,
      signer,
      await officer.ok('POST /identities/:id/register-tx', { params: { id: me.party.id } }),
    );
  }
  return { client, wallet, partyId: me.party.id };
}
