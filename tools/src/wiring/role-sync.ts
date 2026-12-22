import { type ContractName, ROLES, ROLE_CODES } from '@land/domain';
import { readContract } from './contract-sources.js';
import { parseSolidityRoles } from './source-parsers.js';

const CONTRACTS: readonly ContractName[] = [
  'IdentityRegistry',
  'LandRegistry',
  'VNDSettlementToken',
  'LandEscrow',
];

/** Held by the LandEscrow contract itself, never by a person (rule 3). */
const CONTRACT_ONLY_ROLES = new Set(['ESCROW_ROLE']);

/**
 * W12: the seed writes `roles` from @land/domain ROLES and the deploy scripts grant from the same
 * list, so the check is that every listed contract role exists and every person role is covered.
 */
export function checkRoleSync(root: string): string[] {
  const problems: string[] = [];
  const declared = new Map(
    CONTRACTS.map((name) => [name, parseSolidityRoles(readContract(root, name))]),
  );
  const granted = new Set<string>();

  for (const code of ROLE_CODES) {
    for (const { contract, role } of ROLES[code].onchain) {
      granted.add(`${contract}.${role}`);
      const preimage = declared.get(contract)?.get(role);
      if (preimage === undefined) problems.push(`${code}: ${contract} không có ${role}`);
      else if (preimage !== role)
        problems.push(`${contract}.${role} băm "${preimage}", không phải "${role}"`);
    }
  }
  for (const [contract, roles] of declared) {
    for (const role of roles.keys()) {
      if (!CONTRACT_ONLY_ROLES.has(role) && !granted.has(`${contract}.${role}`)) {
        problems.push(`${contract}.${role} không thuộc vai trò nào trong domain ROLES`);
      }
    }
  }
  return problems;
}
