import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  bankRef,
  canonicalJson,
  certHash,
  documentHash,
  landKey,
  newIdentityId,
  recordHash,
  registryRef,
} from '../src/hashing.js';

const SALT = `0x${'01'.repeat(32)}` as const;

function oracleSha256(...parts: Buffer[]): string {
  return `0x${createHash('sha256').update(Buffer.concat(parts)).digest('hex')}`;
}

describe('hashing', () => {
  it('landKey is keccak256 of the UTF-8 land code (standard test vector)', () => {
    expect(landKey('abc')).toBe(
      '0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45',
    );
  });

  it('documentHash is sha256(salt || content)', () => {
    expect(documentHash(SALT, Buffer.from('hello'))).toBe(
      '0x2e997ef63bcfa3477ae8a0625220e717c407ba0fdfd0074cc79afdfd44073a76',
    );
  });

  it('rejects a salt that is not 32 bytes', () => {
    expect(() => documentHash('0x01', Buffer.from('x'))).toThrow(/32 bytes/);
  });

  it('canonical JSON sorts keys at every level and has no whitespace', () => {
    expect(canonicalJson({ b: '1', a: { d: [true, null], c: 'x' } })).toBe(
      '{"a":{"c":"x","d":[true,null]},"b":"1"}',
    );
  });

  it('certHash and recordHash hash the canonical JSON with the salt', () => {
    const parcel = { area_m2: '120.50', land_code: 'DEMO-0001' };
    const expected = oracleSha256(
      Buffer.alloc(32, 1),
      Buffer.from('{"area_m2":"120.50","land_code":"DEMO-0001"}'),
    );
    expect(recordHash(SALT, parcel)).toBe(expected);
    expect(certHash(SALT, { land_code: 'DEMO-0001', area_m2: '120.50' })).toBe(expected);
  });

  it('registryRef binds the entry number and UTC registration time', () => {
    const at = new Date(Date.UTC(2026, 11, 22, 3, 4, 5));
    expect(registryRef(SALT, 'SO-123', at)).toBe(
      oracleSha256(Buffer.alloc(32, 1), Buffer.from('SO-123#2026-12-22T03:04:05.000Z')),
    );
  });

  it('bankRef is keccak256 of "orgId:reference"', () => {
    expect(bankRef('bank-1', 'ref-9')).toBe(landKey('bank-1:ref-9'));
  });

  it('identity ids are random 32-byte values', () => {
    const a = newIdentityId();
    expect(a).toMatch(/^0x[0-9a-f]{64}$/);
    expect(newIdentityId()).not.toBe(a);
  });
});
