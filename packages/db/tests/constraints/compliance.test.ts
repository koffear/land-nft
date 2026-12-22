import { sql } from 'kysely';
import { afterAll, describe, expect, it } from 'vitest';
import { advanceDeal, bytes32, createDeal, createWorld, daysFromNow } from '../fixtures.js';
import { createTestDatabase, expectViolation } from '../test-database.js';

const { db } = await createTestDatabase();
const second = await createTestDatabase();
afterAll(async () => {
  await db.destroy();
  await second.db.destroy();
});

function insertAudit(target = db, entityId = 'deal-1') {
  return target
    .insertInto('audit_logs')
    .values({ action: 'READ_PARTY', entity: 'parties', entity_id: entityId, purpose: 'Kiểm thử' })
    .execute();
}

describe('rule 13: legal rules', () => {
  it('rejects overlapping periods for one code', async () => {
    await expectViolation(
      db
        .insertInto('legal_rules')
        .values({
          code: 'PIT_LAND_TRANSFER',
          citation: 'Trùng',
          params: '{}',
          effective: '[2027-01-01,2028-01-01)',
        })
        .execute(),
      'legal_rules_no_overlap',
    );
  });
});

describe('rule 14: share grants and data subject requests', () => {
  it('never counts more views than allowed', async () => {
    const world = await createWorld(db);
    const consent = await db
      .insertInto('data_consents')
      .values({
        party_id: world.seller,
        purpose: 'Chia sẻ hồ sơ',
        recipient: 'Bên mua',
        notice_version: 'v1',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const grant = await db
      .insertInto('share_grants')
      .values({
        consent_id: consent.id,
        parcel_id: world.parcel,
        token_hash: bytes32(),
        fields: ['area_m2'],
        max_views: 1,
        expires_at: daysFromNow(1),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const view = () =>
      db
        .updateTable('share_grants')
        .set((eb) => ({ views: eb('views', '+', 1) }))
        .where('id', '=', grant.id)
        .execute();
    await view();
    await expectViolation(view(), 'share_grants_views_within_limit');
  });

  it('needs a legal reason to reject a personal data request', async () => {
    const world = await createWorld(db);
    await expectViolation(
      db
        .insertInto('data_subject_requests')
        .values({
          party_id: world.seller,
          kind: 'DELETION',
          status: 'REJECTED',
          due_at: daysFromNow(30),
        })
        .execute(),
      'data_subject_requests_rejection_has_reason',
    );
  });
});

describe('rule 15: append-only logs', () => {
  it('refuses to change or delete audit logs and deal transitions', async () => {
    await insertAudit();
    await expectViolation(
      db.updateTable('audit_logs').set({ purpose: 'Sửa' }).execute(),
      'audit_logs_append_only',
    );
    await expectViolation(db.deleteFrom('audit_logs').execute(), 'audit_logs_append_only');
    await expectViolation(sql`TRUNCATE audit_logs`.execute(db), 'audit_logs_append_only');

    const world = await createWorld(db);
    await createDeal(db, world);
    await expectViolation(
      db.updateTable('deal_transitions').set({ tx_hash: null }).execute(),
      'deal_transitions_append_only',
    );
    await expectViolation(
      db.deleteFrom('deal_transitions').execute(),
      'deal_transitions_append_only',
    );
    await expectViolation(
      sql`TRUNCATE deal_transitions CASCADE`.execute(db),
      'deal_transitions_append_only',
    );
  });

  it('chains each audit row to the previous one', async () => {
    const { db: fresh } = second;
    await insertAudit(fresh, 'a');
    await insertAudit(fresh, 'b');
    const rows = await sql<{ linked: boolean; digest_ok: boolean; first: boolean }>`
      SELECT
        prev_hash IS NOT DISTINCT FROM lag(row_hash) OVER (ORDER BY id) AS linked,
        row_hash = audit_log_digest(prev_hash, audit_logs) AS digest_ok,
        prev_hash IS NULL AS first
      FROM audit_logs ORDER BY id`.execute(fresh);
    expect(rows.rows).toEqual([
      { linked: true, digest_ok: true, first: true },
      { linked: true, digest_ok: true, first: false },
    ]);
  });

  it('does not fork when two transactions write at the same time', async () => {
    const { db: fresh } = second;
    const writers = Array.from({ length: 8 }, (_, index) =>
      fresh.transaction().execute(async (trx) => {
        await insertAudit(trx, `parallel-${index}`);
        await sql`SELECT pg_sleep(0.05)`.execute(trx);
      }),
    );
    await Promise.all(writers);
    const broken = await sql<{ count: string }>`
      SELECT count(*) FROM (
        SELECT prev_hash IS NOT DISTINCT FROM lag(row_hash) OVER (ORDER BY id) AS linked,
               row_hash = audit_log_digest(prev_hash, audit_logs) AS digest_ok
        FROM audit_logs
      ) chain WHERE NOT (linked AND digest_ok)`.execute(fresh);
    expect(broken.rows[0]?.count).toBe('0');
  });

  it('records each deal state change with its chain tx', async () => {
    const world = await createWorld(db);
    const deal = await createDeal(db, world);
    await advanceDeal(db, deal, 'DEPOSITED');
    const transitions = await db
      .selectFrom('deal_transitions')
      .select(['from_state', 'to_state', 'tx_hash'])
      .where('deal_id', '=', deal)
      .orderBy('id')
      .execute();
    expect(transitions.map((row) => [row.from_state, row.to_state])).toEqual([
      [null, 'DRAFT'],
      ['DRAFT', 'CREATED'],
      ['CREATED', 'DEPOSITED'],
    ]);
    expect(transitions[0]?.tx_hash).toBeNull();
    expect(transitions.slice(1).every((row) => row.tx_hash?.startsWith('0x'))).toBe(true);
  });
});
