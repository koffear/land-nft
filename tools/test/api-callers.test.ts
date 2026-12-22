import { describe, expect, it } from 'vitest';
import { checkCallers, isCalled } from '../src/wiring/api-callers.js';

describe('W08 nơi gọi route API', () => {
  it('counts a route key, a built path, and a shared path only with its method', () => {
    expect(isCalled('GET /deals/:id', "useApiQuery('GET /deals/:id')", true)).toBe(true);
    expect(isCalled('POST /internal/bank/events', "callback('/internal/bank/events')", false)).toBe(
      true,
    );
    expect(isCalled('POST /deals/:id', "apiAs(page, 'POST', `/deals/${id}`)", true)).toBe(true);
    expect(isCalled('POST /deals/:id', "apiAs(page, 'GET', `/deals/${id}`)", true)).toBe(false);
    expect(isCalled('GET /deals', "'GET /deals/:id'", false)).toBe(false);
  });

  it('reports an uncalled route and a stale exemption', () => {
    expect(checkCallers(['GET /ghost', 'GET /listings'], "api('GET /listings')")).toEqual([
      expect.stringContaining('GET /ghost'),
      expect.stringContaining('GET /listings: đã có nơi gọi'),
    ]);
  });
});
