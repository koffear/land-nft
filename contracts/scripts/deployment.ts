import type { NetworkConnection } from 'hardhat/types/network';
import { type ContractName, ROLES, ROLE_CODES, type RoleCode } from '@land/domain';
import { type Address, type Hex, keccak256, parseAbi, stringToBytes } from 'viem';

type Viem = NetworkConnection['viem'];

/** Person roles that hold contract roles; SYSTEM_ADMIN and AUDITOR hold none. */
export const GRANTED_ROLE_CODES = ROLE_CODES.filter((code) => ROLES[code].onchain.length > 0);

export type RoleAssignments = Record<RoleCode, readonly Address[]>;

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

const roleHash = (role: string) => keccak256(stringToBytes(role));

/**
 * Grants follow @land/domain ROLES (W12 checks every listed role exists with that preimage).
 * ESCROW_ROLE on the registry and the receipt token goes to LandEscrow and nobody else.
 */
export async function grantRoles(
  viem: Viem,
  contracts: LandContracts,
  assignments: Partial<RoleAssignments>,
  admin: Address,
): Promise<void> {
  const addressOf: Record<ContractName, Address> = {
    IdentityRegistry: contracts.identity.address,
    LandRegistry: contracts.registry.address,
    VNDSettlementToken: contracts.vnd.address,
    LandEscrow: contracts.escrow.address,
  };
  const plan: { contract: Address; role: Hex; account: Address }[] = [
    {
      contract: addressOf.LandRegistry,
      role: roleHash('ESCROW_ROLE'),
      account: addressOf.LandEscrow,
    },
    {
      contract: addressOf.VNDSettlementToken,
      role: roleHash('ESCROW_ROLE'),
      account: addressOf.LandEscrow,
    },
  ];
  for (const code of GRANTED_ROLE_CODES) {
    for (const { contract, role } of ROLES[code].onchain) {
      for (const account of assignments[code] ?? []) {
        plan.push({ contract: addressOf[contract], role: roleHash(role), account });
      }
    }
  }

  const wallet = await viem.getWalletClient(admin);
  const publicClient = await viem.getPublicClient();
  for (const { contract, role, account } of plan) {
    const hash = await wallet.writeContract({
      address: contract,
      abi: accessControlAbi,
      functionName: 'grantRole',
      args: [role, account],
    });
    await publicClient.waitForTransactionReceipt({ hash });
  }
}
