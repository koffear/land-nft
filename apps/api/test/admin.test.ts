import { describe, expect, it } from 'vitest';
import { login } from '@land/devstack';
import { stack, staff } from './support/actors.js';

const admin = staff('admin');
const auditor = staff('auditor');

describe('quản trị', () => {
  it('pages through accounts with a cursor', async () => {
    const first = await admin.ok<{ items: { id: string }[]; nextCursor: string | null }>(
      'GET /admin/users',
      { query: { limit: '2' } },
    );
    expect(first.items).toHaveLength(2);
    if (!first.nextCursor) throw new Error('Thiếu trang tiếp theo');
    const second = await admin.ok<{ items: { id: string }[] }>('GET /admin/users', {
      query: { limit: '2', cursor: first.nextCursor },
    });
    expect(second.items.map((item) => item.id)).not.toContain(first.items[0]?.id);
  });

  it('assigns a role that takes effect on the next request', async () => {
    const person = await login(stack.apiUrl, 'co-holder');
    const { userId } = await person.ok<{ userId: string }>('GET /me');
    expect((await person.call('GET /admin/audit-logs')).body.code).toBe('ROLE_REQUIRED');
    const unknown = await admin.call('POST /admin/staff-assignments', {
      body: { userId, organizationId: '00000000-0000-4000-8000-000000000000', roleCode: 'AUDITOR' },
    });
    expect(unknown.body.code).toBe('INVALID_INPUT');
    const organizations = await admin.ok<{ id: string; kind: string }[]>(
      'GET /admin/organizations',
    );
    expect(organizations.map((item) => item.id)).toContain(stack.world.organizations.operator);
    await admin.ok('POST /admin/staff-assignments', {
      body: {
        userId,
        organizationId: stack.world.organizations.operator,
        roleCode: 'AUDITOR',
        validTo: new Date(Date.now() + 60_000).toISOString(),
      },
    });
    expect((await person.call('GET /admin/audit-logs')).status).toBe(200);
  });

  it('reports how far the indexer is behind the chain', async () => {
    const sync = await admin.ok<{
      head: string;
      contracts: { lag: string }[];
      openMismatches: number;
    }>('GET /admin/sync');
    expect(sync.contracts.length).toBe(4);
    const checks = await auditor.ok<{ items: { scope: string; matched: boolean }[] }>(
      'GET /admin/reconciliations',
      { query: { limit: '100' } },
    );
    const open = checks.items.filter((item) => !item.matched);
    expect(sync.openMismatches).toBe(open.length);
    // A bank payoff below the registered secured amount is flagged for review by design; drift is not.
    expect(open.filter((item) => item.scope !== 'RESTRICTION')).toEqual([]);
  });
});

describe('kiểm toán', () => {
  it('records each read of personal data with its purpose', async () => {
    const logs = await auditor.ok<{
      items: { action: string; purpose: string | null; row_hash: string }[];
    }>('GET /admin/audit-logs', { query: { limit: '100' } });
    const reads = logs.items.filter((item) => item.action === 'PERSONAL_DATA_READ');
    expect(reads.length).toBeGreaterThan(0);
    expect(reads.every((item) => item.purpose)).toBe(true);
  });

  it('lists AML alerts and reconciliation results', async () => {
    const alerts = await auditor.ok<{ items: unknown[] }>('GET /admin/aml-alerts');
    const reconciliations = await auditor.ok<{ items: unknown[] }>('GET /admin/reconciliations');
    expect(Array.isArray(alerts.items) && Array.isArray(reconciliations.items)).toBe(true);
    expect(
      (await auditor.call('GET /admin/aml-alerts', { query: { cursor: 'not-a-cursor' } })).body
        .code,
    ).toBe('INVALID_INPUT');
  });
});
