import { fileURLToPath } from 'node:url';
import { network } from 'hardhat';
import { getAddress } from 'viem';
import { deployLandContracts } from './deployment.js';
import { networkParams, writeDeployment } from './network-params.js';

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const chainId = await publicClient.getChainId();
const [deployer] = await viem.getWalletClients();
if (deployer === undefined) throw new Error('Không có ví triển khai');

const accounts = (await viem.getWalletClients()).map((client) =>
  getAddress(client.account.address),
);
const { treasury } = networkParams(chainId, accounts);
const startBlock = await publicClient.getBlockNumber();
const contracts = await deployLandContracts(viem, deployer.account.address, treasury);

const file = writeDeployment({
  chainId,
  startBlock: startBlock.toString(),
  contracts: {
    IdentityRegistry: getAddress(contracts.identity.address),
    LandRegistry: getAddress(contracts.registry.address),
    VNDSettlementToken: getAddress(contracts.vnd.address),
    LandEscrow: getAddress(contracts.escrow.address),
  },
});
console.log(`Đã triển khai trên chain ${chainId}, ghi địa chỉ vào ${fileURLToPath(file)}`);
