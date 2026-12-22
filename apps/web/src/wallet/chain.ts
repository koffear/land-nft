import { LOCAL_CHAIN_ID } from '@land/chain/browser';
import { type Chain, defineChain } from 'viem';
import { hardhat, sepolia } from 'viem/chains';
import { env } from '../env.js';

/** The one chain this deployment talks to, reached through the RPC the operator configured. */
export const appChain: Chain = defineChain({
  ...(env.VITE_CHAIN_ID === LOCAL_CHAIN_ID ? hardhat : sepolia),
  rpcUrls: { default: { http: [env.VITE_RPC_URL] } },
});

/** Demo signing also needs the local chain, so a public deployment can never offer it (prompt 11.3). */
export const DEMO_ON_THIS_CHAIN = env.VITE_CHAIN_ID === LOCAL_CHAIN_ID;
