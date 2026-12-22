import { ROLES, ROLE_CODES } from '@land/domain';
import { sql } from 'kysely';
import { afterAll, describe, expect, it } from 'vitest';
import { LEGAL_RULES } from '../seeds/legal-rules.js';
import { seedReferenceData } from '../src/seed.js';
import { createWorld, insertParcel, insertRestriction } from './fixtures.js';
import { createTestDatabase } from './test-database.js';

const { db } = await createTestDatabase();
afterAll(() => db.destroy());

describe('seed', () => {
  it('stores the nine roles of @land/domain with their contract roles, and is idempotent', async () => {
    await seedReferenceData(db);
    const roles = await db.selectFrom('roles').selectAll().orderBy('code').execute();
    expect(roles.map((role) => role.code)).toEqual([...ROLE_CODES].sort());
    const officer = roles.find((role) => role.code === 'LAND_OFFICER');
    expect(officer?.onchain_roles).toEqual(
      ROLES.LAND_OFFICER.onchain.map(({ contract, role }) => `${contract}.${role}`),
    );
    const rules = await db.selectFrom('legal_rules').select('code').execute();
    expect(rules).toHaveLength(LEGAL_RULES.length);
  });

  it('picks TRANSFER_CONDITIONS by date, switching on 2027-07-01', async () => {
    const articleOn = async (day: string) => {
      const result = await sql<{ article: number }>`
        SELECT (params->>'article')::int AS article FROM legal_rules
        WHERE code = 'TRANSFER_CONDITIONS' AND effective @> ${day}::date`.execute(db);
      return result.rows.map((row) => row.article);
    };
    expect(await articleOn('2027-06-30')).toEqual([45]);
    expect(await articleOn('2027-07-01')).toEqual([28]);
  });
});

describe('public_parcels view', () => {
  it('shows blocking status and warnings but no restriction kind, mortgage or retired parcel', async () => {
    const world = await createWorld(db);
    await insertRestriction(db, world, { kind: 'SEIZURE' });
    await insertRestriction(db, world, { kind: 'MORTGAGE', mortgagee_org_id: world.bank });
    await insertRestriction(db, world, { kind: 'INFO_PLANNING' });
    const parcel = await db
      .selectFrom('parcels')
      .select('land_code')
      .where('id', '=', world.parcel)
      .executeTakeFirstOrThrow();
    const row = await db
      .selectFrom('public_parcels')
      .selectAll()
      .where('land_code', '=', parcel.land_code)
      .executeTakeFirstOrThrow();
    expect(row.transfer_blocked).toBe(true);
    expect(row.warnings).toEqual(['INFO_PLANNING']);
    expect(Object.keys(row).sort()).toEqual([
      'area_m2',
      'commune_code',
      'land_code',
      'land_use_code',
      'map_sheet_no',
      'parcel_no',
      'province_code',
      'record_hash',
      'term_end',
      'transfer_blocked',
      'warnings',
    ]);

    const retired = await insertParcel(db);
    await db.updateTable('parcels').set({ status: 'RETIRED' }).where('id', '=', retired).execute();
    const visible = await db.selectFrom('public_parcels').select('land_code').execute();
    expect(visible).toHaveLength(1);
  });
});
