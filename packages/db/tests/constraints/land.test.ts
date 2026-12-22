import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  type World,
  bytes32,
  createWorld,
  insertHolding,
  insertParcel,
  insertParty,
  insertRestriction,
} from '../fixtures.js';
import { createTestDatabase, expectViolation } from '../test-database.js';

const { db } = await createTestDatabase();
afterAll(() => db.destroy());

function insertCertificate(world: World, parcelId: string) {
  return db
    .insertInto('certificates')
    .values({
      parcel_id: parcelId,
      serial_enc: bytes32(),
      serial_hmac: bytes32(),
      registry_no: `CS-${randomUUID()}`,
      issued_on: '2026-01-15',
      issued_by: world.landOffice,
      cert_hash: bytes32(),
      salt: bytes32(),
    })
    .execute();
}

describe('rule 1: one active parcel, certificate and representative', () => {
  it('allows one ACTIVE parcel per land code; a retired one frees the code', async () => {
    const code = `LC-${randomUUID()}`;
    const first = await insertParcel(db, code);
    await expectViolation(insertParcel(db, code), 'parcels_one_active_per_land_code');
    await db.updateTable('parcels').set({ status: 'RETIRED' }).where('id', '=', first).execute();
    await expect(insertParcel(db, code)).resolves.toBeTypeOf('string');
  });

  it('allows one current certificate per parcel', async () => {
    const world = await createWorld(db);
    await insertCertificate(world, world.parcel);
    await expectViolation(
      insertCertificate(world, world.parcel),
      'certificates_one_current_per_parcel',
    );
  });

  it('allows one current representative per parcel', async () => {
    const world = await createWorld(db);
    const joint = { parcel_id: world.parcel, form: 'JOINT', is_representative: true } as const;
    await insertHolding(db, { ...joint, party_id: world.seller });
    await expectViolation(
      insertHolding(db, { ...joint, party_id: world.buyer }),
      'holdings_one_current_representative',
    );
  });
});

describe('rule 3: holdings', () => {
  it('rejects overlapping periods for the same person and parcel', async () => {
    const world = await createWorld(db);
    await insertHolding(db, { parcel_id: world.parcel, party_id: world.seller, form: 'SOLE' });
    await expectViolation(
      db
        .insertInto('holdings')
        .values({
          parcel_id: world.parcel,
          party_id: world.seller,
          form: 'SOLE',
          valid_from: new Date(Date.now() - 1000),
          valid_to: new Date(Date.now() + 1000),
        })
        .execute(),
      'holdings_no_overlap',
    );
  });

  it('has a share only in SHARED holdings', async () => {
    const world = await createWorld(db);
    await expectViolation(
      insertHolding(db, {
        parcel_id: world.parcel,
        party_id: world.seller,
        form: 'SOLE',
        share: '1',
      }),
      'holdings_share_only_when_shared',
    );
    await expectViolation(
      insertHolding(db, { parcel_id: world.parcel, party_id: world.seller, form: 'SHARED' }),
      'holdings_share_only_when_shared',
    );
  });

  it('checks at commit that shares sum to 1', async () => {
    const world = await createWorld(db);
    await expectViolation(
      db.transaction().execute(async (trx) => {
        await insertHolding(trx, {
          parcel_id: world.parcel,
          party_id: world.seller,
          form: 'SHARED',
          share: '0.5',
        });
        await insertHolding(trx, {
          parcel_id: world.parcel,
          party_id: world.buyer,
          form: 'SHARED',
          share: '0.4',
        });
      }),
      'holdings_shares_sum_to_one',
    );
  });

  it('checks at commit that a parcel has one holding form', async () => {
    const world = await createWorld(db);
    await expectViolation(
      db.transaction().execute(async (trx) => {
        await insertHolding(trx, {
          parcel_id: world.parcel,
          party_id: world.seller,
          form: 'JOINT',
        });
        await insertHolding(trx, {
          parcel_id: world.parcel,
          party_id: world.buyer,
          form: 'SHARED',
          share: '1',
        });
      }),
      'holdings_one_form_per_parcel',
    );
  });

  it('checks at commit that SOLE means one holder', async () => {
    const world = await createWorld(db);
    await expectViolation(
      db.transaction().execute(async (trx) => {
        await insertHolding(trx, { parcel_id: world.parcel, party_id: world.seller, form: 'SOLE' });
        await insertHolding(trx, { parcel_id: world.parcel, party_id: world.buyer, form: 'SOLE' });
      }),
      'holdings_sole_has_one_holder',
    );
  });

  it('accepts a transfer that closes old holdings and opens new shared ones in one transaction', async () => {
    const world = await createWorld(db);
    const coBuyer = await insertParty(db);
    const sole = await insertHolding(db, {
      parcel_id: world.parcel,
      party_id: world.seller,
      form: 'SOLE',
    });
    await db.transaction().execute(async (trx) => {
      await insertHolding(trx, {
        parcel_id: world.parcel,
        party_id: world.buyer,
        form: 'SHARED',
        share: '0.6',
      });
      await insertHolding(trx, {
        parcel_id: world.parcel,
        party_id: coBuyer,
        form: 'SHARED',
        share: '0.4',
      });
      await trx
        .updateTable('holdings')
        .set({ valid_to: new Date() })
        .where('id', '=', sole)
        .execute();
    });
    const current = await db
      .selectFrom('holdings')
      .select('party_id')
      .where('parcel_id', '=', world.parcel)
      .where('valid_to', 'is', null)
      .execute();
    expect(current).toHaveLength(2);
  });
});

describe('rule 4: proposer differs from approver on change requests', () => {
  it('rejects a change request approved by its proposer', async () => {
    const world = await createWorld(db);
    const request = {
      kind: 'MINT',
      payload: JSON.stringify({ land_code: 'LC-1' }),
      legal_basis_doc: world.document,
      proposer_id: world.officer,
    } as const;
    await expectViolation(
      db
        .insertInto('change_requests')
        .values({ ...request, approver_id: world.officer })
        .execute(),
      'change_requests_approver_differs',
    );
    await expect(
      db
        .insertInto('change_requests')
        .values({ ...request, approver_id: world.approver })
        .execute(),
    ).resolves.toBeDefined();
  });
});

describe('rule 5: restrictions', () => {
  it('allows one open row per kind and parcel; lifting frees the kind', async () => {
    const world = await createWorld(db);
    const seizure = await insertRestriction(db, world, { kind: 'SEIZURE' });
    await expectViolation(
      insertRestriction(db, world, { kind: 'SEIZURE' }),
      'restrictions_one_open_per_kind',
    );
    await db
      .updateTable('restrictions')
      .set({ lifted_at: new Date(), lift_basis_doc: world.document, lifted_by: world.officer })
      .where('id', '=', seizure)
      .execute();
    await expect(insertRestriction(db, world, { kind: 'SEIZURE' })).resolves.toBeTypeOf('string');
  });

  it('has a mortgagee exactly when the kind is MORTGAGE', async () => {
    const world = await createWorld(db);
    await expectViolation(
      insertRestriction(db, world, { kind: 'MORTGAGE' }),
      'restrictions_mortgagee_iff_mortgage',
    );
    await expectViolation(
      insertRestriction(db, world, { kind: 'SEIZURE', mortgagee_org_id: world.bank }),
      'restrictions_mortgagee_iff_mortgage',
    );
    await expect(
      insertRestriction(db, world, { kind: 'MORTGAGE', mortgagee_org_id: world.bank }),
    ).resolves.toBeTypeOf('string');
  });

  it('records lifted_at and lift_basis_doc together', async () => {
    const world = await createWorld(db);
    await expectViolation(
      insertRestriction(db, world, { kind: 'INJUNCTION', lifted_at: new Date() }),
      'restrictions_lift_has_basis',
    );
    await expectViolation(
      insertRestriction(db, world, { kind: 'INJUNCTION', lift_basis_doc: world.document }),
      'restrictions_lift_has_basis',
    );
  });

  it('marks only the four blocking kinds as blocking', async () => {
    const world = await createWorld(db);
    for (const kind of [
      'DISPUTE',
      'SEIZURE',
      'INJUNCTION',
      'RECOVERY_DECISION',
      'INFO_PLANNING',
      'INFO_RECOVERY_NOTICE',
    ] as const) {
      await insertRestriction(db, world, { kind });
    }
    await insertRestriction(db, world, { kind: 'MORTGAGE', mortgagee_org_id: world.bank });
    const rows = await db
      .selectFrom('restrictions')
      .select(['kind', 'is_blocking'])
      .where('parcel_id', '=', world.parcel)
      .orderBy('kind')
      .execute();
    expect(rows.filter((row) => row.is_blocking).map((row) => row.kind)).toEqual([
      'DISPUTE',
      'SEIZURE',
      'INJUNCTION',
      'RECOVERY_DECISION',
    ]);
  });
});
