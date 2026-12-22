import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { type ApiClient, STAFF, login } from '@land/devstack';
import { anonymous, stack, staff } from './support/actors.js';

type Access = { kind: 'public' | 'authenticated' | 'hmac' } | { kind: 'roles'; roles: string[] };
interface Operation {
  'x-access': Access;
}

const spec = JSON.parse(
  readFileSync(new URL('../../../docs/openapi.json', import.meta.url), 'utf8'),
) as { paths: Record<string, Record<string, Operation>> };
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
// Logging out here would end the shared staff sessions the other files reuse; auth.test covers it.
const SKIP_SIGNED_IN = new Set(['POST /auth/logout']);

const routes = Object.entries(spec.paths).flatMap(([path, operations]) =>
  Object.entries(operations).map(([method, operation]) => ({
    route: `${method.toUpperCase()} ${path.replace(/\{(\w+)\}/g, ':$1')}` as `GET /${string}`,
    access: operation['x-access'],
  })),
);

const personas = new Map<string, { client: () => ApiClient; roles: readonly string[] }>();
beforeAll(async () => {
  const citizen = await login(stack.apiUrl, 'officer-free');
  personas.set('citizen', { client: () => citizen, roles: [] });
  for (const [person, spec] of Object.entries(STAFF))
    personas.set(person, { client: () => staff(person), roles: spec.roles });
});

const request = (route: string) => ({
  params: params(route),
  ...(!route.startsWith('GET') && { body: {} }),
});
const params = (route: string) =>
  Object.fromEntries(
    [...route.matchAll(/:(\w+)/g)].map(([, name = '']) => [
      name,
      name === 'code' ? 'KHONG-CO' : name === 'hash' ? `0x${'0'.repeat(64)}` : UNKNOWN_ID,
    ]),
  );

/** Each route is tried by a stranger, a plain citizen and every staff role (prompt 9.2 role matrix). */
describe('ma trận quyền', () => {
  it.each(routes)('$route', async ({ route, access }) => {
    const anon = await anonymous().call(route, request(route));
    if (access.kind === 'public') {
      expect(anon.status, JSON.stringify(anon.body)).not.toBe(401);
      return;
    }
    expect(anon.status).toBe(401);
    if (access.kind === 'hmac') {
      for (const [, persona] of personas)
        expect((await persona.client().call(route, request(route))).status).toBe(401);
      return;
    }
    if (SKIP_SIGNED_IN.has(route)) return;
    for (const [name, persona] of personas) {
      const reply = await persona.client().call(route, request(route));
      const allowed =
        !('roles' in access) || access.roles.some((role) => persona.roles.includes(role));
      expect(reply.status, `${name}: ${JSON.stringify(reply.body)}`).not.toBe(401);
      if (allowed) expect(reply.body.code, name).not.toBe('ROLE_REQUIRED');
      else expect([reply.status, reply.body.code], name).toEqual([403, 'ROLE_REQUIRED']);
    }
  });
});
