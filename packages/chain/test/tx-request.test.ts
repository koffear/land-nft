import { describe, expect, it } from 'vitest';
import { landRegistryAbi, reviveArgs, toJsonArg } from '../src/index.js';

describe('TxRequest args', () => {
  it('round-trips bigints, tuples and arrays through JSON', () => {
    const change = {
      kind: 0,
      tokenId: 0n,
      to: '0x0000000000000000000000000000000000000001',
      landKey: `0x${'11'.repeat(32)}`,
      certHash: `0x${'22'.repeat(32)}`,
      recordHash: `0x${'33'.repeat(32)}`,
      termEnd: 1_800_000_000n,
      coHolders: [`0x${'44'.repeat(32)}`],
      legalBasisHash: `0x${'55'.repeat(32)}`,
    };
    const json = JSON.parse(JSON.stringify([change].map(toJsonArg))) as ReturnType<
      typeof toJsonArg
    >[];
    expect(reviveArgs(landRegistryAbi, 'propose', json)).toEqual([{ ...change, kind: 0n }]);
  });

  it('picks the overload by argument count', () => {
    const args = [
      '0x0000000000000000000000000000000000000001',
      '0x0000000000000000000000000000000000000002',
      '7',
    ];
    expect(reviveArgs(landRegistryAbi, 'safeTransferFrom', args)[2]).toBe(7n);
  });

  it('rejects an unknown function', () => {
    expect(() => reviveArgs(landRegistryAbi, 'mintFreely', [])).toThrow(TypeError);
  });
});
