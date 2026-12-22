import {
  type TxRequest,
  identityRegistryAbi,
  landEscrowAbi,
  landRegistryAbi,
  reviveArgs,
  vndSettlementTokenAbi,
} from '@land/chain/browser';
import type { Abi, Account, Address, Chain, Hex, Transport, WalletClient } from 'viem';
import { appChain } from './chain.js';

export interface Signer {
  address: Address;
  label: string;
  signMessage(message: string): Promise<Hex>;
  send(request: TxRequest): Promise<Hex>;
}

const ABIS: Record<TxRequest['contract'], Abi> = {
  IdentityRegistry: identityRegistryAbi,
  LandRegistry: landRegistryAbi,
  VNDSettlementToken: vndSettlementTokenAbi,
  LandEscrow: landEscrowAbi,
};

/** Signs what the API prepared, only if it is meant for this chain and this wallet. */
export function signerFrom(client: WalletClient<Transport, Chain, Account>, label: string): Signer {
  const address = client.account.address;
  return {
    address,
    label,
    signMessage: (message) => client.signMessage({ account: client.account, message }),
    send: (request) => {
      if (request.chainId !== appChain.id)
        throw new Error('Yêu cầu ký dành cho một mạng khác với mạng đang dùng.');
      if (request.from.toLowerCase() !== address.toLowerCase()) {
        throw new Error(`Việc này phải ký bằng ví ${request.from}, không phải ví đang chọn.`);
      }
      const abi = ABIS[request.contract];
      return client.writeContract({
        address: request.address,
        abi,
        functionName: request.functionName,
        args: reviveArgs(abi, request.functionName, request.args),
        account: client.account,
        chain: appChain,
      });
    },
  };
}
