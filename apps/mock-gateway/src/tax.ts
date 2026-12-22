import { applyRate } from '@land/domain';
import { z } from 'zod';
import type { Callback } from './callback.js';
import { HttpError, type Route, parseJson } from './http.js';

/** Days the mock tax office gives to pay a notice; illustrative, not a legal parameter. */
const TAX_DUE_DAYS = 30;
const DAY_MS = 86_400_000;

const ruleSchema = z.object({ code: z.string().min(1), rate: z.string().min(1) });
const declarationSchema = z.object({
  declarationId: z.string().min(1),
  price: z.string().regex(/^\d+$/),
  rules: z.object({ seller: ruleSchema, buyer: ruleSchema }),
  exemptions: z
    .object({ seller: z.string().min(1).optional(), buyer: z.string().min(1).optional() })
    .default({}),
});

type Declaration = z.infer<typeof declarationSchema>;

/** The rates come from the API's legal_rules row in force (rule 9); the mock never knows a rate itself. */
function assess(declaration: Declaration, noticeNo: string, issuedAt: Date) {
  const price = BigInt(declaration.price);
  const line = (
    obligation: 'PIT' | 'REGISTRATION_FEE',
    payerRole: 'SELLER' | 'BUYER',
    side: 'seller' | 'buyer',
  ) => {
    const exemptionReason = declaration.exemptions[side] ?? null;
    const rule = declaration.rules[side];
    return {
      obligation,
      payerRole,
      ruleCode: rule.code,
      amount: exemptionReason === null ? applyRate(price, rule.rate).toString() : '0',
      exemptionReason,
    };
  };
  return {
    declarationId: declaration.declarationId,
    noticeNo,
    issuedAt: issuedAt.toISOString(),
    dueDate: new Date(issuedAt.getTime() + TAX_DUE_DAYS * DAY_MS).toISOString().slice(0, 10),
    notices: [line('PIT', 'SELLER', 'seller'), line('REGISTRATION_FEE', 'BUYER', 'buyer')],
  };
}

export function taxRoutes(
  callback: Callback,
  now: () => Date,
  log: (entry: Record<string, unknown>) => void,
): Route[] {
  const issued = new Map<string, { request: string; notice: ReturnType<typeof assess> }>();
  return [
    {
      method: 'POST',
      pattern: '/tax/declarations',
      group: 'tax',
      access: 'hmac',
      handle: (request) => {
        const declaration = parseJson(declarationSchema, request);
        const fingerprint = JSON.stringify(declaration);
        const existing = issued.get(declaration.declarationId);
        if (existing && existing.request !== fingerprint) {
          throw new HttpError(409, 'DECLARATION_CONFLICT', 'Tờ khai đã nộp với nội dung khác');
        }
        if (existing) return { status: 202, json: { noticeNo: existing.notice.noticeNo } };
        const notice = assess(
          declaration,
          `DEMO-TB-${String(issued.size + 1).padStart(6, '0')}`,
          now(),
        );
        issued.set(declaration.declarationId, { request: fingerprint, notice });
        const deliveries = request.duplicate ? 2 : 1;
        for (let delivery = 0; delivery < deliveries; delivery += 1) {
          callback('/internal/tax/events', notice).catch((error: unknown) => {
            log({
              level: 'error',
              message: 'Không báo được thông báo thuế cho API',
              noticeNo: notice.noticeNo,
              error: String(error),
            });
          });
        }
        return { status: 202, json: { noticeNo: notice.noticeNo } };
      },
    },
  ];
}
