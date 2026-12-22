import { network } from 'hardhat';
import { getAddress } from 'viem';
import { grantRoles } from './deployment.js';
import { networkParams, readDeployment } from './network-params.js';

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const chainId = await publicClient.getChainId();
const clients = await viem.getWalletClients();
const admin = clients[0];
if (admin === undefined) throw new Error('Không có ví quản trị');

const { contracts: addresses } = readDeployment(chainId);
const contracts = {
  identity: await viem.getContractAt('IdentityRegistry', addresses.IdentityRegistry),
  registry: await viem.getContractAt('LandRegistry', addresses.LandRegistry),
  vnd: await viem.getContractAt('VNDSettlementToken', addresses.VNDSettlementToken),
  escrow: await viem.getContractAt('LandEscrow', addresses.LandEscrow),
};
const { roles } = networkParams(
  chainId,
  clients.map((client) => getAddress(client.account.address)),
);
await grantRoles(viem, contracts, roles, admin.account.address);
console.log(`Đã cấp vai trò trên chain ${chainId}`);
