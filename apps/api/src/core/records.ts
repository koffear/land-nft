import type { CanonicalJson } from '@land/chain';

// The canonical JSON behind certHash and recordHash (prompt 8.2). Defined once: minting and
// registration must hash the same shape or the chain and the database drift apart.

export interface ParcelFields {
  land_code: string;
  area_m2: string;
  land_use_code: string;
  term_end: string | null;
}

/** No holder in the record: who holds the land is on chain as the owner and co-holder ids. */
export function parcelRecord(parcel: ParcelFields): CanonicalJson {
  return {
    area_m2: parcel.area_m2,
    land_code: parcel.land_code,
    land_use_code: parcel.land_use_code,
    term_end: parcel.term_end,
  };
}

export function certificateRecord(
  landCode: string,
  certificate: { serial: string; registryNo: string; issuedOn: string },
): CanonicalJson {
  return {
    issued_on: certificate.issuedOn,
    land_code: landCode,
    registry_no: certificate.registryNo,
    serial: certificate.serial,
  };
}

const SECONDS_PER_DAY = 86_400n;
const MS_PER_SECOND = 1000n;

/** LandRegistry.termEnd: seconds at the start of the end day, 0 for land without a term. */
export function termEndSeconds(termEnd: string | null): bigint {
  return termEnd === null ? 0n : BigInt(Date.parse(`${termEnd}T00:00:00Z`)) / MS_PER_SECOND;
}

export const daysToSeconds = (days: number) => BigInt(days) * SECONDS_PER_DAY;
export const secondsToDate = (seconds: bigint) => new Date(Number(seconds * MS_PER_SECOND));
export const toBytes = (hex: string) => Buffer.from(hex.slice(2), 'hex');
export const toHex = (bytes: Buffer): `0x${string}` => `0x${bytes.toString('hex')}`;
