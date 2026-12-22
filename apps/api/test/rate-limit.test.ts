import { describe, expect, it } from 'vitest';
import type { ApiEnv } from '../src/core/env.js';
import { RateLimiter } from '../src/core/rate-limit.js';
import type { ApiRequest } from '../src/core/request.js';

const request = (path: string, ip = '10.0.0.1') => ({ path, ip }) as ApiRequest;
const limiter = (on = true) => new RateLimiter({ API_RATE_LIMITS: on } as ApiEnv);

describe('RateLimiter', () => {
  it('allows 30 sign-in requests a minute per address and refuses the 31st', () => {
    const subject = limiter();
    for (let index = 0; index < 30; index += 1) subject.check(request('/auth/vneid/start'), 0);
    expect(() => {
      subject.check(request('/auth/vneid/start'), 1);
    }).toThrow(expect.objectContaining({ code: 'RATE_LIMITED' }));
    expect(() => {
      subject.check(request('/auth/vneid/start', '10.0.0.2'), 1);
    }).not.toThrow();
    expect(() => {
      subject.check(request('/auth/vneid/start'), 60_000);
    }).not.toThrow();
  });

  it('leaves other routes and switched-off limits alone', () => {
    const subject = limiter();
    for (let index = 0; index < 500; index += 1) subject.check(request('/deals'), 0);
    const off = limiter(false);
    for (let index = 0; index < 500; index += 1) off.check(request('/auth/x'), 0);
  });
});
