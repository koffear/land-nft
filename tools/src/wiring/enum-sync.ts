import {
  CHANGE_KINDS,
  DEAL_STATES,
  ONCHAIN_DEAL_STATES,
  RESTRICTION_FLAGS,
  RESTRICTION_KINDS,
} from '@land/domain';
import { describeMismatch, readContract, readMigrations } from './contract-sources.js';
import { parseSolidityEnum, parseSolidityFlags, parseSqlEnum } from './source-parsers.js';

/** W04: one set of states, change kinds and flags across Solidity, the database and @land/domain. */
export function checkEnumSync(root: string): string[] {
  const escrow = readContract(root, 'LandEscrow');
  const registry = readContract(root, 'LandRegistry');
  const migrations = readMigrations(root);

  const solidityStates = parseSolidityEnum(escrow, 'State');
  const solidityKinds = parseSolidityEnum(registry, 'ChangeKind');
  const solidityFlags = parseSolidityFlags(registry);
  // The database has no NONE (no such deal) and starts at an off-chain DRAFT.
  const expectedDbStates = ['DRAFT', ...solidityStates.filter((state) => state !== 'NONE')];

  return [
    ...describeMismatch(
      'LandEscrow.State ↔ domain ONCHAIN_DEAL_STATES',
      solidityStates,
      ONCHAIN_DEAL_STATES,
    ),
    ...describeMismatch(
      'LandEscrow.State ↔ kiểu CSDL deal_state',
      expectedDbStates,
      parseSqlEnum(migrations, 'deal_state'),
    ),
    ...describeMismatch('LandEscrow.State ↔ domain DEAL_STATES', expectedDbStates, DEAL_STATES),
    ...describeMismatch(
      'LandRegistry.ChangeKind ↔ domain CHANGE_KINDS',
      solidityKinds,
      CHANGE_KINDS,
    ),
    ...describeMismatch(
      'LandRegistry.ChangeKind ↔ kiểu CSDL change_kind',
      solidityKinds,
      parseSqlEnum(migrations, 'change_kind'),
    ),
    ...describeMismatch(
      'Cờ LandRegistry ↔ domain RESTRICTION_FLAGS',
      [...solidityFlags],
      Object.entries(RESTRICTION_FLAGS),
    ),
    ...describeMismatch(
      'Cờ LandRegistry ↔ kiểu CSDL restriction_kind',
      [...solidityFlags.keys()],
      parseSqlEnum(migrations, 'restriction_kind'),
    ),
    ...describeMismatch(
      'domain RESTRICTION_KINDS ↔ RESTRICTION_FLAGS',
      Object.keys(RESTRICTION_FLAGS),
      RESTRICTION_KINDS,
    ),
  ];
}
