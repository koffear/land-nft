import { createHmac, timingSafeEqual } from 'node:crypto';

/** HMAC between the API and mock-gateway, both directions (prompt 8.5, 9.3 `/internal/*`). */
export const SIGNATURE_HEADER = 'x-gateway-signature';
export const TIMESTAMP_HEADER = 'x-gateway-timestamp';
/** A signed request older or newer than this is refused, so a captured one cannot be replayed later. */
export const SIGNATURE_MAX_AGE_MS = 300_000;

function digest(
  secret: string,
  timestamp: string,
  method: string,
  path: string,
  body: string,
): Buffer {
  return createHmac('sha256', secret)
    .update(`${timestamp}\n${method.toUpperCase()}\n${path}\n${body}`)
    .digest();
}

export function signGatewayRequest(
  secret: string,
  request: { method: string; path: string; body: string },
  now = Date.now(),
): Record<string, string> {
  const timestamp = String(now);
  return {
    [TIMESTAMP_HEADER]: timestamp,
    [SIGNATURE_HEADER]: digest(
      secret,
      timestamp,
      request.method,
      request.path,
      request.body,
    ).toString('hex'),
  };
}

export function verifyGatewayRequest(
  secret: string,
  request: {
    method: string;
    path: string;
    body: string;
    timestamp: string | undefined;
    signature: string | undefined;
  },
  now = Date.now(),
): boolean {
  if (request.timestamp === undefined || request.signature === undefined) return false;
  const sentAt = Number(request.timestamp);
  if (!Number.isSafeInteger(sentAt) || Math.abs(now - sentAt) > SIGNATURE_MAX_AGE_MS) return false;
  const expected = digest(secret, request.timestamp, request.method, request.path, request.body);
  const given = Buffer.from(request.signature, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}
