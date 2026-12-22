import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  type DeployedContract,
  type Deployment,
  identityRegistryAbi,
  landEscrowAbi,
  landRegistryAbi,
  parseDeployment,
  type TxRequest,
  toJsonArg,
  vndSettlementTokenAbi,
} from '@land/chain';
import { CONTRACT_ERRORS, type ContractErrorName, DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import {
  type Abi,
  type Address,
  BaseError,
  ContractFunctionRevertedError,
  http,
  type PublicClient,
  createPublicClient,
  keccak256,
  stringToBytes,
} from 'viem';
import type { ApiEnv } from './env.js';
import { ENV } from './tokens.js';

const ABIS = {
  IdentityRegistry: identityRegistryAbi,
  LandRegistry: landRegistryAbi,
  VNDSettlementToken: vndSettlementTokenAbi,
  LandEscrow: landEscrowAbi,
} as const satisfies Record<DeployedContract, Abi>;

/** Errors of every contract: a LandEscrow call can revert inside LandRegistry or the token. */
const ALL_ERRORS: Abi = Object.values(ABIS).flatMap((abi) =>
  abi.filter((item) => item.type === 'error'),
);

function revertName(error: unknown): ContractErrorName | undefined {
  if (!(error instanceof BaseError)) return undefined;
  const reverted = error.walk((cause) => cause instanceof ContractFunctionRevertedError);
  if (!(reverted instanceof ContractFunctionRevertedError)) return undefined;
  const name = reverted.data?.errorName;
  return CONTRACT_ERRORS.find((known) => known === name);
}

@Injectable()
export class ChainService {
  readonly client: PublicClient;
  readonly deployment: Deployment;

  constructor(@Inject(ENV) env: ApiEnv) {
    const file = fileURLToPath(import.meta.resolve(`@land/chain/deployments/${env.CHAIN_ID}.json`));
    this.deployment = parseDeployment(JSON.parse(readFileSync(file, 'utf8')), file);
    this.client = createPublicClient({ transport: http(env.RPC_URL), cacheTime: 0 });
  }

  address(contract: DeployedContract): Address {
    return this.deployment.contracts[contract];
  }

  /** Runs the call against the current chain state first; a revert becomes CONTRACT_REVERT with its name. */
  async prepare(
    contract: DeployedContract,
    functionName: string,
    args: readonly unknown[],
    from: Address,
  ): Promise<TxRequest> {
    const address = this.address(contract);
    // Widened to Abi: the function name and args come from each service, checked by the simulation itself.
    const abi: Abi = [...ABIS[contract], ...ALL_ERRORS];
    try {
      await this.client.simulateContract({
        address,
        abi,
        functionName,
        args,
        account: from,
      });
    } catch (error) {
      const name = revertName(error);
      if (name === undefined) throw error;
      throw new DomainError('CONTRACT_REVERT', `Hợp đồng sẽ từ chối giao dịch: ${name}`, {
        error: name,
      });
    }
    return {
      chainId: this.deployment.chainId,
      contract,
      address,
      functionName,
      args: args.map(toJsonArg),
      from,
    };
  }

  /** Deadlines follow chain time: on a local chain tests move it ahead of the wall clock. */
  async now(): Promise<bigint> {
    return (await this.client.getBlock({ blockTag: 'latest' })).timestamp;
  }

  /** Staff roles are checked on chain too when a transaction is prepared (prompt 9.2). */
  async requireRole(contract: DeployedContract, role: string, account: Address): Promise<void> {
    const granted = await this.client.readContract({
      address: this.address(contract),
      abi: landRegistryAbi,
      functionName: 'hasRole',
      args: [keccak256(stringToBytes(role)), account],
    });
    if (!granted) {
      throw new DomainError(
        'ONCHAIN_ROLE_MISSING',
        `Ví ký chưa có vai trò ${role} trên ${contract}`,
        { contract, role },
      );
    }
  }
}
