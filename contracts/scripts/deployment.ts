import type { NetworkConnection } from 'hardhat/types/network';
import { type Address, type Hex, parseAbi } from 'viem';

type Viem = NetworkConnection['viem'];

export interface RoleAssignments {
  identityOfficers: Address[];
  landOfficers: Address[];
  landApprovers: Address[];
  notaries: Address[];
  taxOfficers: Address[];
  escrowBanks: Address[];
  restrictionAuthorities: Address[];
  arbiters: Address[];
}

const accessControlAbi = parseAbi(['function grantRole(bytes32 role, address account)']);

/** Deployment order from the prompt: identity, land registry, receipt token, escrow. */
export async function deployLandContracts(viem: Viem, admin: Address, treasury: Address) {
  const identity = await viem.deployContract('IdentityRegistry', [admin]);
  const registry = await viem.deployContract('LandRegistry', [admin, identity.address]);
  const vnd = await viem.deployContract('VNDSettlementToken', [admin]);
  const escrow = await viem.deployContract('LandEscrow', [
    admin,
    registry.address,
    vnd.address,
    treasury,
  ]);
  return { identity, registry, vnd, escrow };
}

export type LandContracts = Awaited<ReturnType<typeof deployLandContracts>>;

/** ESCROW_ROLE on the registry and the receipt token goes to LandEscrow and nobody else. */
export async function grantRoles(
  viem: Viem,
  { identity, registry, vnd, escrow }: LandContracts,
  assignments: RoleAssignments,
  admin: Address,
): Promise<void> {
  const plan: { contract: Address; role: Hex; accounts: readonly Address[] }[] = [
    {
      contract: identity.address,
      role: await identity.read.IDENTITY_ROLE(),
      accounts: assignments.identityOfficers,
    },
    {
      contract: registry.address,
      role: await registry.read.OFFICER_ROLE(),
      accounts: assignments.landOfficers,
    },
    {
      contract: registry.address,
      role: await registry.read.APPROVER_ROLE(),
      accounts: assignments.landApprovers,
    },
    {
      contract: registry.address,
      role: await registry.read.RESTRICTION_ROLE(),
      accounts: assignments.restrictionAuthorities,
    },
    {
      contract: registry.address,
      role: await registry.read.ESCROW_ROLE(),
      accounts: [escrow.address],
    },
    { contract: vnd.address, role: await vnd.read.BANK_ROLE(), accounts: assignments.escrowBanks },
    { contract: vnd.address, role: await vnd.read.ESCROW_ROLE(), accounts: [escrow.address] },
    {
      contract: escrow.address,
      role: await escrow.read.NOTARY_ROLE(),
      accounts: assignments.notaries,
    },
    {
      contract: escrow.address,
      role: await escrow.read.TAX_ROLE(),
      accounts: assignments.taxOfficers,
    },
    {
      contract: escrow.address,
      role: await escrow.read.OFFICER_ROLE(),
      accounts: assignments.landOfficers,
    },
    {
      contract: escrow.address,
      role: await escrow.read.APPROVER_ROLE(),
      accounts: assignments.landApprovers,
    },
    {
      contract: escrow.address,
      role: await escrow.read.ARBITER_ROLE(),
      accounts: assignments.arbiters,
    },
  ];

  const wallet = await viem.getWalletClient(admin);
  const publicClient = await viem.getPublicClient();
  for (const { contract, role, accounts } of plan) {
    for (const account of accounts) {
      const hash = await wallet.writeContract({
        address: contract,
        abi: accessControlAbi,
        functionName: 'grantRole',
        args: [role, account],
      });
      await publicClient.waitForTransactionReceipt({ hash });
    }
  }
}
