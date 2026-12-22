import { http } from 'viem';
import { createConfig, injected } from 'wagmi';
import { getWalletClient } from 'wagmi/actions';
import { appChain } from './chain.js';
import { type Signer, signerFrom } from './signer.js';

export const wagmiConfig = createConfig({
  chains: [appChain],
  connectors: [injected()],
  transports: { [appChain.id]: http() },
});

export async function browserSigner(): Promise<Signer> {
  const client = await getWalletClient(wagmiConfig, { chainId: appChain.id });
  return signerFrom(client, 'Ví trình duyệt');
}
