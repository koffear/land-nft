import type { TxRequest } from '@land/chain/browser';
import type { DealState, RestrictionKind, RoleCode } from '@land/domain';

/**
 * What the web reads from each route: the fields it renders, as the API services return them.
 * The integration and E2E tests run the real API, so a renamed field fails there.
 */
interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface Me {
  userId: string;
  displayName: string;
  roles: { role: RoleCode; organizationId: string; organizationName: string }[];
  party: { id: string; kind: string; canReceiveLand: boolean; verifiedUntil: string | null } | null;
  wallets: {
    address: string;
    purpose: 'PERSONAL' | 'STAFF';
    organizationName: string | null;
    onChain: boolean;
  }[];
}

export interface PublicParcel {
  landCode: string;
  provinceCode: string;
  communeCode: string;
  mapSheetNo: string;
  parcelNo: string;
  areaM2: string;
  landUseCode: string;
  termEnd: string | null;
  transferBlocked: boolean;
  warnings: RestrictionKind[];
}

interface ParcelVerification {
  landCode: string;
  onChain: boolean;
  recordHashMatches: boolean;
  transferBlockedMatches: boolean;
  chainId?: number;
  registry?: string;
}

export interface MyParcel {
  id: string;
  landCode: string;
  areaM2: string;
  landUseCode: string;
  status: string;
  form: string;
  representative: boolean;
  share: string | null;
}

export interface ParcelRecord extends Omit<PublicParcel, 'transferBlocked' | 'warnings'> {
  id: string;
  status: string;
  holders: {
    partyId: string;
    fullName: string;
    form: string;
    share: string | null;
    representative: boolean;
  }[];
  restrictions: {
    id: string;
    kind: RestrictionKind;
    blocking: boolean;
    basisNo: string;
    imposedAt: string;
    onChain: boolean;
    securedAmount: string | null;
    mortgagee: string | null;
  }[];
  certificate: { registryNo: string; issuedOn: string } | null;
}

interface Check {
  rule: string;
  passed: boolean;
  reason: string;
}

interface Eligibility {
  eligible: boolean;
  checks: Check[];
  warnings: RestrictionKind[];
}

interface DealSummary {
  id: string;
  state: DealState;
  landCode: string;
  price: string;
  fundBy: string;
  notarizeBy: string;
  createdAt: string;
}

export interface DealStep {
  action: string;
  actor: string;
  label: string;
  deadline: string | null;
}

export interface DealView {
  id: string;
  state: DealState;
  onchainDealId: string | null;
  price: string;
  deposit: string;
  fundBy: string;
  notarizeBy: string;
  termsDocId: string;
  parcel: { id: string; landCode: string; areaM2: string; landUseCode: string } | null;
  warnings: RestrictionKind[];
  myRoles: string[];
  parties: {
    partyId: string;
    role: string;
    fullName: string;
    mustConsent: boolean;
    consentedAt: string | null;
  }[];
  landHolders: { fullName: string; representative: boolean }[];
  money: {
    heldInEscrow: string;
    bankLocks: { id: string; purpose: string; amount: string; status: string }[];
    payouts: { beneficiary: string; amount: string; status: string }[];
    mortgagePayoff: string | null;
  };
  taxNotices: {
    id: string;
    obligation: string;
    payerRole: 'SELLER' | 'BUYER';
    amount: string;
    estimate: string | null;
    exemptionReason: string | null;
    dueDate: string | null;
    paidAt: string | null;
    noticeNo: string | null;
    documentId: string | null;
  }[];
  notarizations: {
    kind: string;
    notarialNo: string;
    form: string;
    notarizedAt: string;
    onChain: boolean;
    documentId: string;
  }[];
  registration: {
    id: string;
    dossierNo: string;
    result: string | null;
    submittedAt: string;
    rejectReason: string | null;
  } | null;
  disputes: { id: string; openedAt: string; outcome: string | null; closedAt: string | null }[];
  transitions: { from: DealState | null; to: DealState; at: string; txHash: string | null }[];
  nextSteps: DealStep[];
  waitingFor: Omit<DealStep, 'action'>[];
}

export interface ChangeRequest {
  id: string;
  kind: string;
  status: string;
  proposer_id: string;
  approver_id: string | null;
  onchain_proposal_id: string | null;
  created_at: string;
  land_code: string | null;
}

export interface PendingIdentity {
  partyId: string;
  kind: string;
  fullName: string;
  wallet: string;
  checks: Check[];
}

export interface Recovery {
  id: string;
  status: 'WAITING' | 'READY' | 'OBJECTED' | 'COMPLETED' | 'CANCELLED';
  waitUntil: string;
  newWallet: string;
  evidenceDocId: string;
  createdAt: string;
  fullName: string;
}

interface Consent {
  id: string;
  purpose: string;
  recipient: string | null;
  grantedAt: string;
  expiresAt: string | null;
  withdrawnAt: string | null;
}

export interface ShareGrant {
  id: string;
  token: string;
  url: string;
  expiresAt: string;
}

interface SharedRecord {
  fields: {
    landCode?: string;
    areaM2?: string;
    landUseCode?: string;
    termEnd?: string | null;
    holders?: { fullName: string; form: string; share: string | null }[];
    restrictions?: { kind: RestrictionKind; basisNo: string; imposedAt: string }[];
    certificate?: { registryNo: string; issuedOn: string } | null;
  };
  watermark: { viewerId: string; viewedAt: string; viewsLeft: number };
  expiresAt: string;
}

interface TxStatus {
  hash: string;
  status: 'PENDING' | 'FAILED' | 'INDEXING' | 'CONFIRMED';
  indexed: boolean;
}

interface TxReply {
  txRequest: TxRequest;
}

export interface Notification {
  id: string;
  template: string;
  payload: Record<string, string>;
  createdAt: string;
  readAt: string | null;
}

export interface AdminUser {
  id: string;
  displayName: string;
  status: string;
  createdAt: string;
  lastLoginAt: string | null;
  roles: { role: RoleCode; organization: string }[];
}

interface SyncStatus {
  chainId: number;
  head: string;
  contracts: { contract: string; lastBlock: string; lag: string; updatedAt: string }[];
  unprocessedEvents: number;
  openMismatches: number;
  outbox: Record<string, number>;
}

interface AuditEntry {
  id: string;
  at: string;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  purpose: string | null;
}

interface Reconciliation {
  id: string;
  scope: string;
  entity_id: string;
  db_value: string | null;
  source_value: string;
  matched: boolean;
  checked_at: string;
}

interface AmlAlert {
  id: string;
  deal_id: string;
  rule_code: string;
  severity: number;
  status: string;
  note: string | null;
  created_at: string;
}

export interface ApiResponses {
  'GET /me': Me;
  'GET /public/parcels': Page<PublicParcel>;
  'GET /public/parcels/:code': PublicParcel & { recordHash: string | null };
  'GET /public/parcels/:code/verify': ParcelVerification;
  'GET /parcels/mine': MyParcel[];
  'GET /parcels/:id': ParcelRecord;
  'GET /staff/parcels/:code': ParcelRecord;
  'GET /share/:token': SharedRecord;
  'POST /parcels/:id/share-grants': ShareGrant;
  'POST /auth/wallet/nonce': { message: string };
  'POST /documents': { id: string };
  'GET /documents/:id': { id: string; kind: string; mime: string; contentBase64: string };
  'POST /deals/eligibility-check': Eligibility;
  'POST /deals': { id: string };
  'GET /deals': Page<DealSummary>;
  'GET /deals/:id': DealView;
  'GET /banks': { id: string; name: string }[];
  'GET /tx/:hash': TxStatus;
  'GET /change-requests': ChangeRequest[];
  'POST /change-requests': { id: string };
  'GET /identities/pending': PendingIdentity[];
  'GET /wallets/recoveries': Recovery[];
  'POST /wallets/recovery': { id: string; status: string; waitUntil: string };
  'GET /me/consents': Consent[];
  'POST /me/data-requests': {
    id: string;
    status: string;
    legalReason: string | null;
    dueAt: string;
  };
  'GET /notifications': Page<Notification>;
  'GET /admin/users': Page<AdminUser>;
  'GET /admin/sync': SyncStatus;
  'GET /admin/audit-logs': Page<AuditEntry>;
  'GET /admin/reconciliations': Page<Reconciliation>;
  'GET /admin/aml-alerts': Page<AmlAlert>;
  'POST /deals/:id/tax-notices': Partial<TxReply> & {
    estimate?: { sellerTax: string; buyerFee: string; isEstimate: true };
  };
  'POST /deals/:id/tx-requests': TxReply;
  'POST /deals/:id/disputes': TxReply & { id: string };
  'POST /deals/:id/registration': TxReply & { id: string };
  'POST /parcels/:id/restrictions': TxReply & { id: string };
  'POST /parcels/:id/mortgages': TxReply & { id: string };
  'POST /wallets/recovery/:id/advance': Partial<TxReply> & { id: string; status: string };
  'GET /admin/organizations': { id: string; name: string; kind: string }[];
  'POST /admin/staff-assignments': { id: string };
  'POST /identities/:id/register-tx': TxReply;
  'POST /change-requests/:id/submit-tx': TxReply;
  'POST /change-requests/:id/decision-tx': TxReply;
  'POST /deals/:id/notarization': TxReply;
  'POST /deals/:id/notarial-cancellation': TxReply;
  'POST /deals/:id/mortgage-release': TxReply;
  'POST /deals/:id/lock-instructions': { id: string; status: string };
  'POST /registrations/:id/approve': TxReply;
  'POST /registrations/:id/reject': TxReply;
  'POST /disputes/:id/ruling': TxReply;
  'POST /restrictions/:id/lift': TxReply;
  'POST /mortgages/:id/release': TxReply;
}
