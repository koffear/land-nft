import { describe, expect, it } from 'vitest';
import {
  parseSolidityEnum,
  parseSolidityFlags,
  parseSolidityRoles,
  parseSqlEnum,
} from '../src/wiring/source-parsers.js';

const solidity = `
  bytes32 public constant OFFICER_ROLE = keccak256("OFFICER_ROLE");
  bytes32 public constant TAX_ROLE = keccak256("TAXES");
  uint32 public constant DISPUTE = 1 << 0;
  uint32 public constant INFO_PLANNING = 1 << 8;
  uint32 public constant BLOCKING_FLAGS = DISPUTE;
  enum State {
    NONE,
    CREATED
  }`;

describe('Solidity parsers', () => {
  it('reads enum members in order', () => {
    expect(parseSolidityEnum(solidity, 'State')).toEqual(['NONE', 'CREATED']);
    expect(() => parseSolidityEnum(solidity, 'Missing')).toThrow(/Missing/);
  });

  it('reads single-bit flags and skips combined masks', () => {
    expect([...parseSolidityFlags(solidity)]).toEqual([
      ['DISPUTE', 1],
      ['INFO_PLANNING', 256],
    ]);
  });

  it('reads role constants with their keccak preimage', () => {
    expect([...parseSolidityRoles(solidity)]).toEqual([
      ['OFFICER_ROLE', 'OFFICER_ROLE'],
      ['TAX_ROLE', 'TAXES'],
    ]);
  });
});

describe('parseSqlEnum', () => {
  it('reads CREATE TYPE values and later ADD VALUE statements', () => {
    const sql = "CREATE TYPE kind AS ENUM ('A', 'B');\nALTER TYPE kind ADD VALUE 'C';";
    expect(parseSqlEnum(sql, 'kind')).toEqual(['A', 'B', 'C']);
    expect(() => parseSqlEnum(sql, 'other')).toThrow(/other/);
  });
});
