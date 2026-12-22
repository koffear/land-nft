import { describe, expect, it } from 'vitest';
import {
  SIGNATURE_HEADER,
  SIGNATURE_MAX_AGE_MS,
  TIMESTAMP_HEADER,
  signGatewayRequest,
  verifyGatewayRequest,
} from '../src/gateway-signature.js';

const request = { method: 'POST', path: '/bank/orders', body: '{"amount":"1"}' };
const NOW = 1_800_000_000_000;

function signed(secret: string, now = NOW) {
  const headers = signGatewayRequest(secret, request, now);
  return { ...request, timestamp: headers[TIMESTAMP_HEADER], signature: headers[SIGNATURE_HEADER] };
}

describe('gateway signature', () => {
  it('accepts a fresh request signed with the shared secret', () => {
    expect(verifyGatewayRequest('s3cret', signed('s3cret'), NOW)).toBe(true);
  });

  it('refuses another secret, a changed body, a missing header and a stale timestamp', () => {
    expect(verifyGatewayRequest('other', signed('s3cret'), NOW)).toBe(false);
    expect(
      verifyGatewayRequest('s3cret', { ...signed('s3cret'), body: '{"amount":"2"}' }, NOW),
    ).toBe(false);
    expect(verifyGatewayRequest('s3cret', { ...signed('s3cret'), signature: undefined }, NOW)).toBe(
      false,
    );
    expect(verifyGatewayRequest('s3cret', signed('s3cret'), NOW + SIGNATURE_MAX_AGE_MS + 1)).toBe(
      false,
    );
  });
});
