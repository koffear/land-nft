import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from './env.js';
import { ENV } from './tokens.js';
import type { ApiRequest } from './request.js';

const WINDOW_MS = 60_000;
/** Requests per client IP per minute for the routes prompt 9.4 names; other routes are not limited. */
const LIMITS: readonly { prefix: string; perMinute: number }[] = [
  { prefix: '/auth/', perMinute: 30 },
  { prefix: '/public/', perMinute: 120 },
  { prefix: '/share/', perMinute: 30 },
];

/** shortcut: in-process counters, so limits are per API instance; move to a shared store before scaling out. */
@Injectable()
export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(@Inject(ENV) private readonly env: ApiEnv) {}

  check(request: ApiRequest, now = Date.now()): void {
    if (!this.env.API_RATE_LIMITS) return;
    const limit = LIMITS.find(({ prefix }) => request.path.startsWith(prefix));
    if (!limit) return;
    const key = `${limit.prefix}|${request.ip ?? 'unknown'}`;
    const window = this.windows.get(key);
    if (!window || now - window.start >= WINDOW_MS) {
      this.windows.set(key, { start: now, count: 1 });
      return;
    }
    window.count += 1;
    if (window.count > limit.perMinute)
      throw new DomainError('RATE_LIMITED', 'Quá nhiều yêu cầu, vui lòng thử lại sau một phút');
  }
}
