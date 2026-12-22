import { describe, expect, it } from 'vitest';
import { routesOf } from '../src/wiring/api-routes.js';

describe('W07 routesOf', () => {
  it('turns OpenAPI paths into the route strings tests use', () => {
    const routes = routesOf({
      paths: {
        '/deals/{id}/tx-requests': { post: { 'x-access': { kind: 'authenticated' } } },
        '/me': { get: {} },
      },
    });
    expect(routes).toEqual([
      { route: 'POST /deals/:id/tx-requests', declared: true },
      { route: 'GET /me', declared: false },
    ]);
  });
});
