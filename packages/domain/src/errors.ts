/** Business error codes and the HTTP status each maps to (RFC 9457 `code`, prompt 9.3, 12.2). */
export const DOMAIN_ERRORS = {
  UNAUTHENTICATED: 401,
  CSRF_MISMATCH: 403,
  FORBIDDEN: 403,
  ROLE_REQUIRED: 403,
  SAME_PERSON: 403,
  NOT_FOUND: 404,
  FEATURE_DISABLED: 404,
  INVALID_INPUT: 400,
  INVALID_STATE: 409,
  CONFLICT: 409,
  IDEMPOTENCY_CONFLICT: 409,
  WALLET_NOT_BOUND: 409,
  WALLET_MISMATCH: 409,
  NOT_ELIGIBLE: 422,
  WARNING_NOT_ACKNOWLEDGED: 422,
  ONCHAIN_ROLE_MISSING: 409,
  CONTRACT_REVERT: 422,
  LEGAL_RULE_MISSING: 500,
  RATE_LIMITED: 429,
  GATEWAY_UNAVAILABLE: 502,
  SHARE_UNAVAILABLE: 410,
  RETENTION_REQUIRED: 409,
  DOCUMENT_TAMPERED: 500,
} as const;

export type DomainErrorCode = keyof typeof DOMAIN_ERRORS;

export class DomainError extends Error {
  readonly status: number;

  constructor(
    readonly code: DomainErrorCode,
    message: string,
    /** Only safe values: ids, contract error names. Never personal data (rule 6). */
    readonly detail?: Record<string, string>,
  ) {
    super(message);
    this.status = DOMAIN_ERRORS[code];
  }
}

/** Every custom error of the four contracts (W03): the API reports `CONTRACT_REVERT` with one of these. */
export const CONTRACT_ERRORS = [
  'AlreadyProcessed',
  'BadState',
  'Blocked',
  'ClosedLoop',
  'IdentityExists',
  'InDeal',
  'InvalidInput',
  'LandAlreadyRegistered',
  'MissingConsent',
  'MortgageNotReleased',
  'NotFreelyTransferable',
  'NotParty',
  'NotVerified',
  'NotYet',
  'RefAlreadyUsed',
  'SamePerson',
  'StaleProposal',
  'TermExpired',
  'TermsMismatch',
  'TooLate',
  'UnknownIdentity',
  'WalletInUse',
] as const;

export type ContractErrorName = (typeof CONTRACT_ERRORS)[number];
