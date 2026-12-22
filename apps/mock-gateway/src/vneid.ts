import { randomBytes } from 'node:crypto';
import { signGatewayRequest } from '@land/chain';
import { z } from 'zod';
import { HttpError, type Route, parseJson } from './http.js';
import { SAMPLE_CITIZENS } from './sample-data.js';

/** A login code is single use and short-lived, like an OAuth authorization code. */
const CODE_TTL_MS = 60_000;
const CODE_BYTES = 24;
/** Level 2 account in the mock identity provider. */
const ASSURANCE_LEVEL = 2;

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function loginPage(state: string): string {
  const people = SAMPLE_CITIZENS.map(
    (person) => `<li><form method="post" action="/vneid/authorize">
      <input type="hidden" name="state" value="${escapeHtml(state)}">
      <button type="submit" name="person" value="${escapeHtml(person.id)}">${escapeHtml(person.fullName)}</button>
    </form></li>`,
  ).join('\n');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>VNeID mô phỏng</title></head><body>
<main><h1>VNeID mô phỏng</h1><p>Bản mô phỏng học thuật. Không có giá trị pháp lý.</p>
<p>Chọn một người mẫu để đăng nhập:</p><ul>${people}</ul></main></body></html>`;
}

export function vneidRoutes(options: {
  redirectUrl: string;
  hmacSecret: string;
  now: () => Date;
}): Route[] {
  const codes = new Map<string, { personId: string; expiresAt: number }>();
  let transactions = 0;
  return [
    {
      method: 'GET',
      pattern: '/vneid/authorize',
      group: 'vneid',
      access: 'browser',
      handle: ({ query }) => {
        // Only the configured callback: an open redirect would hand login codes to anyone.
        if (query.get('redirect_uri') !== options.redirectUrl) {
          throw new HttpError(400, 'BAD_REDIRECT', 'redirect_uri không được phép');
        }
        return { status: 200, html: loginPage(query.get('state') ?? '') };
      },
    },
    {
      method: 'POST',
      pattern: '/vneid/authorize',
      group: 'vneid',
      access: 'browser',
      handle: ({ body }) => {
        const form = new URLSearchParams(body);
        const person = SAMPLE_CITIZENS.find((candidate) => candidate.id === form.get('person'));
        if (!person) throw new HttpError(400, 'UNKNOWN_PERSON', 'Không có người mẫu này');
        const code = randomBytes(CODE_BYTES).toString('base64url');
        codes.set(code, { personId: person.id, expiresAt: options.now().getTime() + CODE_TTL_MS });
        const target = new URL(options.redirectUrl);
        target.searchParams.set('code', code);
        target.searchParams.set('state', form.get('state') ?? '');
        return { status: 303, redirect: target.toString() };
      },
    },
    {
      method: 'POST',
      pattern: '/vneid/token',
      group: 'vneid',
      access: 'hmac',
      handle: (request) => {
        const { code } = parseJson(z.object({ code: z.string().min(1) }), request);
        const grant = codes.get(code);
        codes.delete(code);
        const person = SAMPLE_CITIZENS.find((candidate) => candidate.id === grant?.personId);
        if (!grant || !person || grant.expiresAt < options.now().getTime()) {
          throw new HttpError(
            400,
            'INVALID_CODE',
            'Mã đăng nhập không hợp lệ, đã dùng hoặc đã hết hạn',
          );
        }
        transactions += 1;
        const assertion = JSON.stringify({
          providerTxnId: `DEMO-VNEID-${String(transactions).padStart(6, '0')}`,
          assuranceLevel: ASSURANCE_LEVEL,
          verifiedAt: options.now().toISOString(),
          person: {
            idNumber: person.idNumber,
            fullName: person.fullName,
            dateOfBirth: person.dateOfBirth,
            address: person.address,
          },
        });
        // The result is signed on its own, so the API can keep it as evidence of the verification.
        const signature = signGatewayRequest(options.hmacSecret, {
          method: 'VNEID',
          path: '/vneid/token',
          body: assertion,
        });
        return { status: 200, json: { assertion, ...signature } };
      },
    },
  ];
}
