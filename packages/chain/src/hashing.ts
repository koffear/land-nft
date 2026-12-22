import { randomBytes } from 'node:crypto';
import {
  type Hex,
  bytesToHex,
  concat,
  hexToBytes,
  keccak256,
  sha256,
  size,
  stringToBytes,
} from 'viem';

/** The only place where on-chain hashes are computed (prompt section 8.2). */

const SALT_BYTES = 32;

/** JSON values allowed in canonical documents. Numbers are excluded so amounts and areas are strings. */
export type CanonicalJson =
  string | boolean | null | CanonicalJson[] | { [key: string]: CanonicalJson };

/** Identity ids are random, never derived from personal data. */
export function newIdentityId(): Hex {
  return bytesToHex(randomBytes(SALT_BYTES));
}

export function newSalt(): Hex {
  return bytesToHex(randomBytes(SALT_BYTES));
}

export function landKey(landCode: string): Hex {
  return keccak256(stringToBytes(landCode));
}

function saltedSha256(salt: Hex, content: Uint8Array): Hex {
  if (size(salt) !== SALT_BYTES) throw new Error(`Salt must be ${SALT_BYTES} bytes`);
  return sha256(concat([hexToBytes(salt), content]));
}

/** Hash of an original document: terms, notarized contract, tax notice, legal basis, rulings. */
export function documentHash(salt: Hex, content: Uint8Array): Hex {
  return saltedSha256(salt, content);
}

/** Keys sorted alphabetically at every level, no whitespace. */
export function canonicalJson(value: CanonicalJson): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key] ?? null)}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

export function certHash(salt: Hex, certificate: CanonicalJson): Hex {
  return saltedSha256(salt, stringToBytes(canonicalJson(certificate)));
}

export function recordHash(recordSalt: Hex, parcel: CanonicalJson): Hex {
  return saltedSha256(recordSalt, stringToBytes(canonicalJson(parcel)));
}

export function registryRef(salt: Hex, cadastralEntryNo: string, registeredAt: Date): Hex {
  return saltedSha256(salt, stringToBytes(`${cadastralEntryNo}#${registeredAt.toISOString()}`));
}

export function bankRef(bankOrgId: string, bankReference: string): Hex {
  return keccak256(stringToBytes(`${bankOrgId}:${bankReference}`));
}
