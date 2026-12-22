// Sinh bởi apps/api/scripts/openapi.ts từ bảng route của API. Không sửa tay: chạy pnpm generate.
import type * as schemas from '@land/domain';
import type { z } from 'zod';

export interface ApiRoutes {
  'GET /admin/aml-alerts': {
    params: Record<never, never>;
    query: z.input<typeof schemas.cursorQuerySchema>;
    body: undefined;
  };
  'GET /admin/audit-logs': {
    params: Record<never, never>;
    query: z.input<typeof schemas.cursorQuerySchema>;
    body: undefined;
  };
  'GET /admin/organizations': {
    params: Record<never, never>;
    query: undefined;
    body: undefined;
  };
  'GET /admin/reconciliations': {
    params: Record<never, never>;
    query: z.input<typeof schemas.cursorQuerySchema>;
    body: undefined;
  };
  'POST /admin/staff-assignments': {
    params: Record<never, never>;
    query: undefined;
    body: z.input<typeof schemas.staffAssignmentSchema>;
  };
  'GET /admin/sync': {
    params: Record<never, never>;
    query: undefined;
    body: undefined;
  };
  'GET /admin/users': {
    params: Record<never, never>;
    query: z.input<typeof schemas.cursorQuerySchema>;
    body: undefined;
  };
  'POST /auth/logout': {
    params: Record<never, never>;
    query: undefined;
    body: undefined;
  };
  'GET /auth/vneid/callback': {
    params: Record<never, never>;
    query: Record<string, string>;
    body: undefined;
  };
  'GET /auth/vneid/start': {
    params: Record<never, never>;
    query: Record<string, string>;
    body: undefined;
  };
  'POST /auth/wallet/nonce': {
    params: Record<never, never>;
    query: undefined;
    body: z.input<typeof schemas.walletNonceSchema>;
  };
  'POST /auth/wallet/verify': {
    params: Record<never, never>;
    query: undefined;
    body: z.input<typeof schemas.walletVerifySchema>;
  };
  'GET /banks': {
    params: Record<never, never>;
    query: undefined;
    body: undefined;
  };
  'GET /change-requests': {
    params: Record<never, never>;
    query: Record<string, string>;
    body: undefined;
  };
  'POST /change-requests': {
    params: Record<never, never>;
    query: undefined;
    body: z.input<typeof schemas.changeRequestSchema>;
  };
  'POST /change-requests/:id/decision-tx': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.changeDecisionSchema>;
  };
  'POST /change-requests/:id/submit-tx': {
    params: { id: string };
    query: undefined;
    body: undefined;
  };
  'GET /deals': {
    params: Record<never, never>;
    query: z.input<typeof schemas.cursorQuerySchema>;
    body: undefined;
  };
  'POST /deals': {
    params: Record<never, never>;
    query: undefined;
    body: z.input<typeof schemas.dealCreateSchema>;
  };
  'GET /deals/:id': {
    params: { id: string };
    query: undefined;
    body: undefined;
  };
  'POST /deals/:id/disputes': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.disputeSchema>;
  };
  'POST /deals/:id/lock-instructions': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.lockInstructionSchema>;
  };
  'POST /deals/:id/mortgage-release': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.mortgageReleaseSchema>;
  };
  'POST /deals/:id/notarial-cancellation': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.notarialCancellationSchema>;
  };
  'POST /deals/:id/notarization': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.notarizationSchema>;
  };
  'POST /deals/:id/registration': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.registrationSchema>;
  };
  'POST /deals/:id/tax-notices': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.taxNoticeSchema>;
  };
  'POST /deals/:id/tx-requests': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.dealTxSchema>;
  };
  'POST /deals/eligibility-check': {
    params: Record<never, never>;
    query: undefined;
    body: z.input<typeof schemas.eligibilitySchema>;
  };
  'POST /disputes/:id/ruling': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.rulingSchema>;
  };
  'POST /documents': {
    params: Record<never, never>;
    query: undefined;
    body: z.input<typeof schemas.documentUploadSchema>;
  };
  'GET /documents/:id': {
    params: { id: string };
    query: undefined;
    body: undefined;
  };
  'POST /identities/:id/register-tx': {
    params: { id: string };
    query: undefined;
    body: undefined;
  };
  'GET /identities/pending': {
    params: Record<never, never>;
    query: undefined;
    body: undefined;
  };
  'POST /internal/bank/events': {
    params: Record<never, never>;
    query: undefined;
    body: Record<string, unknown>;
  };
  'POST /internal/tax/events': {
    params: Record<never, never>;
    query: undefined;
    body: Record<string, unknown>;
  };
  'GET /listings': {
    params: Record<never, never>;
    query: z.input<typeof schemas.cursorQuerySchema>;
    body: undefined;
  };
  'POST /listings': {
    params: Record<never, never>;
    query: undefined;
    body: z.input<typeof schemas.listingSchema>;
  };
  'PATCH /listings/:id': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.listingUpdateSchema>;
  };
  'GET /me': {
    params: Record<never, never>;
    query: undefined;
    body: undefined;
  };
  'GET /me/consents': {
    params: Record<never, never>;
    query: undefined;
    body: undefined;
  };
  'DELETE /me/consents/:id': {
    params: { id: string };
    query: undefined;
    body: undefined;
  };
  'POST /me/data-requests': {
    params: Record<never, never>;
    query: undefined;
    body: z.input<typeof schemas.dataRequestSchema>;
  };
  'POST /mortgages/:id/release': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.liftSchema>;
  };
  'GET /notifications': {
    params: Record<never, never>;
    query: z.input<typeof schemas.cursorQuerySchema>;
    body: undefined;
  };
  'POST /notifications/:id/read': {
    params: { id: string };
    query: undefined;
    body: undefined;
  };
  'GET /parcels/:id': {
    params: { id: string };
    query: undefined;
    body: undefined;
  };
  'POST /parcels/:id/mortgages': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.mortgageSchema>;
  };
  'POST /parcels/:id/restrictions': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.restrictionSchema>;
  };
  'POST /parcels/:id/share-grants': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.shareGrantSchema>;
  };
  'GET /parcels/mine': {
    params: Record<never, never>;
    query: undefined;
    body: undefined;
  };
  'GET /public/parcels': {
    params: Record<never, never>;
    query: Record<string, string>;
    body: undefined;
  };
  'GET /public/parcels/:code': {
    params: { code: string };
    query: undefined;
    body: undefined;
  };
  'GET /public/parcels/:code/verify': {
    params: { code: string };
    query: undefined;
    body: undefined;
  };
  'POST /registrations/:id/approve': {
    params: { id: string };
    query: undefined;
    body: undefined;
  };
  'POST /registrations/:id/reject': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.registrationRejectSchema>;
  };
  'POST /restrictions/:id/lift': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.liftSchema>;
  };
  'DELETE /share-grants/:id': {
    params: { id: string };
    query: undefined;
    body: undefined;
  };
  'GET /share/:token': {
    params: { token: string };
    query: undefined;
    body: undefined;
  };
  'GET /staff/parcels/:code': {
    params: { code: string };
    query: undefined;
    body: undefined;
  };
  'GET /tx/:hash': {
    params: { hash: string };
    query: undefined;
    body: undefined;
  };
  'GET /wallets/recoveries': {
    params: Record<never, never>;
    query: undefined;
    body: undefined;
  };
  'POST /wallets/recovery': {
    params: Record<never, never>;
    query: undefined;
    body: z.input<typeof schemas.walletRecoverySchema>;
  };
  'POST /wallets/recovery/:id/advance': {
    params: { id: string };
    query: undefined;
    body: z.input<typeof schemas.walletRecoveryAdvanceSchema>;
  };
}
