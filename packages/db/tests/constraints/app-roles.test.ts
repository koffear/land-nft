import { afterAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/connection.js';
import { createWorld, insertDraftDeal, insertHolding } from '../fixtures.js';
import { createTestDatabase } from '../test-database.js';

/** SQLSTATE insufficient_privilege. */
const DENIED = { code: '42501' };

const { db, url } = await createTestDatabase();
const api = createDatabase(url, 'land_api');
const indexer = createDatabase(url, 'land_indexer');
afterAll(async () => {
  await Promise.all([db.destroy(), api.destroy(), indexer.destroy()]);
});

describe('rule 1: only the indexer writes chain-owned columns', () => {
  it('lets the API draft deals and edit parcel attributes', async () => {
    const world = await createWorld(db);
    await expect(insertDraftDeal(api, world)).resolves.toBeTypeOf('string');
    await api
      .updateTable('parcels')
      .set({ area_m2: '99.50' })
      .where('id', '=', world.parcel)
      .execute();
  });

  it('refuses API writes to deals.state, holdings, parcels.token_id and record_version', async () => {
    const world = await createWorld(db);
    const deal = await insertDraftDeal(db, world);
    await expect(
      api.updateTable('deals').set({ state: 'CREATED' }).where('id', '=', deal).execute(),
    ).rejects.toMatchObject(DENIED);
    await expect(
      insertHolding(api, {
        parcel_id: world.parcel,
        party_id: world.seller,
        form: 'SOLE',
        is_representative: true,
      }),
    ).rejects.toMatchObject(DENIED);
    await expect(
      api.updateTable('parcels').set({ token_id: '7' }).where('id', '=', world.parcel).execute(),
    ).rejects.toMatchObject(DENIED);
    await expect(
      api
        .updateTable('parcels')
        .set({ record_version: '7' })
        .where('id', '=', world.parcel)
        .execute(),
    ).rejects.toMatchObject(DENIED);
    await expect(api.deleteFrom('holdings').execute()).rejects.toMatchObject(DENIED);
  });

  it('lets the indexer write them', async () => {
    const world = await createWorld(db);
    await indexer
      .updateTable('parcels')
      .set({ token_id: '8', record_version: '1' })
      .where('id', '=', world.parcel)
      .execute();
    await insertHolding(indexer, {
      parcel_id: world.parcel,
      party_id: world.seller,
      form: 'SOLE',
      is_representative: true,
    });
  });
});
