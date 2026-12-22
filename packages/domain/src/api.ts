import { z } from 'zod';
import { CHANGE_KINDS } from './change-kind.js';
import { changePayloadSchema } from './change-payload.js';
import { RESTRICTION_KINDS } from './restriction.js';
import { ROLE_CODES } from './roles.js';

// Request bodies shared by the API (validation) and the web (forms), prompt section 4.

const uuid = z.uuid();
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/, 'Địa chỉ ví không hợp lệ');
/** Whole đồng as a decimal string: amounts never travel as JSON numbers (prompt 8.4). */
export const vndSchema = z.string().regex(/^(0|[1-9]\d*)$/, 'Số tiền phải là số nguyên đồng');
const positiveVnd = z.string().regex(/^[1-9]\d*$/, 'Số tiền phải lớn hơn 0');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const walletNonceSchema = z.object({ address });
export const walletVerifySchema = z.object({
  message: z.string().min(1),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
  purpose: z.enum(['PERSONAL', 'STAFF']),
  role: z.enum(ROLE_CODES).optional(),
});

export const walletRecoverySchema = z.object({
  message: z.string().min(1),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
  evidenceDocId: uuid,
});
export const walletRecoveryAdvanceSchema = z.object({ action: z.enum(['OBJECT', 'CONFIRM']) });

export const DOCUMENT_KINDS = [
  'LEGAL_BASIS',
  'DEAL_TERMS',
  'NOTARIZED_CONTRACT',
  'NOTARIAL_CANCELLATION',
  'TAX_NOTICE',
  'RESTRICTION_DECISION',
  'LIFT_DECISION',
  'MORTGAGE_RELEASE',
  'DISPUTE_CLAIM',
  'RULING',
  'REJECTION_REASON',
  'IDENTITY_EVIDENCE',
] as const;

export const documentUploadSchema = z.object({
  kind: z.enum(DOCUMENT_KINDS),
  contentBase64: z.string().min(1),
  containsPersonalData: z.boolean(),
});

export const changeRequestSchema = z.object({
  kind: z.enum(CHANGE_KINDS),
  /** MINT: the LIS land code to bring on chain; other kinds: the parcel id. */
  landCode: z.string().min(1).optional(),
  parcelId: uuid.optional(),
  toPartyId: uuid.optional(),
  /** MINT takes holders from the LIS record; other kinds state the new holding or lineage. */
  payload: changePayloadSchema.optional(),
  legalBasisDocId: uuid,
});
export const changeDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reasonDocId: uuid.optional(),
});

export const restrictionSchema = z.object({
  kind: z.enum(RESTRICTION_KINDS).exclude(['MORTGAGE']),
  basisNo: z.string().min(1),
  basisDocId: uuid,
});
export const mortgageSchema = z.object({
  lenderOrgId: uuid,
  securedAmount: positiveVnd,
  basisNo: z.string().min(1),
  basisDocId: uuid,
});
export const liftSchema = z.object({ liftDocId: uuid });

export const SHAREABLE_FIELDS = [
  'land_code',
  'area_m2',
  'land_use_code',
  'term_end',
  'holders',
  'restrictions',
  'certificate',
] as const;
/** Upper bounds for a QR share: a code is a short-lived, few-views grant. */
const MAX_SHARE_DAYS = 30;
const MAX_SHARE_VIEWS = 20;
export const shareGrantSchema = z.object({
  fields: z.array(z.enum(SHAREABLE_FIELDS)).min(1),
  maxViews: z.number().int().min(1).max(MAX_SHARE_VIEWS),
  days: z.number().int().min(1).max(MAX_SHARE_DAYS),
});

export const listingSchema = z.object({
  parcelId: uuid,
  askPrice: positiveVnd,
  description: z.string().max(2000).optional(),
  planningDisclosed: z.boolean(),
});
export const listingUpdateSchema = z.object({ status: z.enum(['OPEN', 'PAUSED', 'CLOSED']) });

export const eligibilitySchema = z.object({
  parcelId: uuid,
  buyerWallet: address,
  price: positiveVnd,
});
export const dealCreateSchema = z.object({
  parcelId: uuid,
  buyerWallet: address,
  price: positiveVnd,
  deposit: positiveVnd,
  fundByDays: z.number().int().min(1),
  notarizeByDays: z.number().int().min(2),
  termsDocId: uuid,
});

export const DEAL_ACTIONS = [
  'CREATE',
  'CONSENT',
  'APPROVE_FUNDS',
  'PLACE_DEPOSIT',
  'FUND_BALANCE',
  'PAY_OBLIGATION',
  'CLAIM_TIMEOUT',
  'VOTE_CANCEL',
  'WITHDRAW',
] as const;
export const dealTxSchema = z.object({
  action: z.enum(DEAL_ACTIONS),
  /** PLACE_DEPOSIT on a parcel with warnings: the buyer confirms having read them (rule 4). */
  warningsAcknowledged: z.boolean().optional(),
  sellerShare: vndSchema.optional(),
  amount: positiveVnd.optional(),
});
export const lockInstructionSchema = z.object({
  purpose: z.enum(['DEPOSIT', 'BALANCE', 'SELLER_TAX', 'BUYER_FEE']),
  amount: positiveVnd,
  bankOrgId: uuid,
});
export const mortgageReleaseSchema = z.object({ payoff: vndSchema, releaseDocId: uuid });
export const notarizationSchema = z.object({
  notarialNo: z.string().min(1),
  form: z.enum(['PAPER', 'E_DIRECT', 'E_ONLINE']),
  documentId: uuid,
});
export const notarialCancellationSchema = z.object({
  notarialNo: z.string().min(1),
  documentId: uuid,
  sellerShare: vndSchema,
});
export const taxNoticeSchema = z.object({
  action: z.enum(['DECLARE', 'ATTEST']),
  exemptions: z
    .object({ seller: z.string().min(1).optional(), buyer: z.string().min(1).optional() })
    .optional(),
});
export const registrationSchema = z.object({
  dossierNo: z.string().min(1),
  certificate: z.object({
    serial: z.string().min(1),
    registryNo: z.string().min(1),
    issuedOn: isoDate,
  }),
});
export const registrationRejectSchema = z.object({ reason: z.string().min(1), reasonDocId: uuid });
export const disputeSchema = z.object({ claimDocId: uuid });
export const rulingSchema = z.object({
  resume: z.boolean(),
  sellerShare: vndSchema,
  rulingDocId: uuid,
});
export const dataRequestSchema = z.object({
  kind: z.enum(['ACCESS', 'CORRECTION', 'DELETION', 'RESTRICTION', 'OBJECTION']),
});
export const staffAssignmentSchema = z.object({
  userId: uuid,
  organizationId: uuid,
  roleCode: z.enum(ROLE_CODES),
  validTo: z.iso.datetime().optional(),
});
export const cursorQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
