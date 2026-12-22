import type { Address, Hex } from 'viem';

// The four external systems (prompt 9.1): the only interfaces in the API, so a real VNeID, bank,
// LIS or tax connector can replace the mock without touching the services.

export interface VerifiedPerson {
  providerTxnId: string;
  assuranceLevel: number;
  verifiedAt: string;
  idNumber: string;
  fullName: string;
  dateOfBirth: string;
  address: string;
  /** The signed assertion as received, kept as evidence of the verification. */
  evidence: string;
}

export interface IdentityProvider {
  authorizeUrl(redirectUri: string, state: string): string;
  exchange(code: string): Promise<VerifiedPerson>;
}

export interface BankOrderView {
  orderId: string;
  status: 'ACCEPTED' | 'CONFIRMED' | 'FAILED';
  txHash: Hex | null;
  reason: string | null;
}

export interface BankGateway {
  order(order: {
    idempotencyKey: string;
    kind: 'LOCK' | 'PAYOUT';
    account: Address;
    amount: bigint;
    bankRef: Hex;
  }): Promise<BankOrderView>;
}

export interface LisParcel {
  landCode: string;
  provinceCode: string;
  communeCode: string;
  mapSheetNo: string;
  parcelNo: string;
  areaM2: string;
  landUseCode: string;
  termEnd: string | null;
  holding: { form: 'SOLE' | 'JOINT'; holderIdNumbers: string[] };
  certificate: { serial: string; registryNo: string; issuedOn: string };
}

export interface LandInformationSystem {
  parcel(landCode: string): Promise<LisParcel>;
  register(entry: {
    dossierNo: string;
    landCode: string;
    newHolderIdNumbers: string[];
  }): Promise<{ cadastralEntryNo: string; registeredAt: string }>;
}

export interface TaxDeclaration {
  declarationId: string;
  price: bigint;
  rules: { seller: { code: string; rate: string }; buyer: { code: string; rate: string } };
  exemptions: { seller?: string; buyer?: string };
}

export interface TaxAuthority {
  declare(declaration: TaxDeclaration): Promise<{ noticeNo: string }>;
}

export const IDENTITY_PROVIDER = Symbol('IdentityProvider');
export const BANK_GATEWAY = Symbol('BankGateway');
export const LAND_INFORMATION_SYSTEM = Symbol('LandInformationSystem');
export const TAX_AUTHORITY = Symbol('TaxAuthority');
