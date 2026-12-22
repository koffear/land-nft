import { afterAll, describe, expect, it } from 'vitest';
import { withChainContext } from '../src/chain-context.js';
import {
  advanceDeal,
  createDeal,
  createWorld,
  insertHolding,
  insertRegistration,
  txHash,
} from './fixtures.js';
import { createTestDatabase } from './test-database.js';

const { db } = await createTestDatabase();
afterAll(() => db.destroy());

describe('a valid deal through every state', () => {
  it('settles and moves the holding in the same transaction as the state change', async () => {
    const world = await createWorld(db);
    const sellerHolding = await insertHolding(db, {
      parcel_id: world.parcel,
      party_id: world.seller,
      form: 'SOLE',
      is_representative: true,
    });
    const deal = await createDeal(db, world);
    await db
      .insertInto('deal_parties')
      .values([
        { deal_id: deal, party_id: world.seller, role: 'SELLER' },
        { deal_id: deal, party_id: world.buyer, role: 'BUYER' },
      ])
      .execute();
    await advanceDeal(
      db,
      deal,
      'DEPOSITED',
      'FUNDED',
      'NOTARIZED',
      'TAX_NOTICED',
      'TAX_PAID',
      'REGISTERING',
    );

    const registration = await insertRegistration(db, world, deal);
    await db
      .updateTable('registrations')
      .set({
        result: 'REGISTERED',
        approver_id: world.approver,
        cadastral_entry_no: 'SĐC-0001',
        registered_at: new Date(),
      })
      .where('id', '=', registration)
      .execute();

    const settleTx = txHash();
    await withChainContext(
      db,
      { txHash: settleTx, actorId: world.approver, evidenceDoc: world.document },
      async (trx) => {
        await trx
          .updateTable('deals')
          .set({ state: 'SETTLED', closed_at: new Date() })
          .where('id', '=', deal)
          .execute();
        await trx
          .updateTable('holdings')
          .set({ valid_to: new Date() })
          .where('id', '=', sellerHolding)
          .execute();
        await insertHolding(trx, {
          parcel_id: world.parcel,
          party_id: world.buyer,
          form: 'SOLE',
          is_representative: true,
          tx_hash: settleTx,
        });
      },
    );

    const transitions = await db
      .selectFrom('deal_transitions')
      .select(['to_state', 'tx_hash', 'actor_id', 'evidence_doc'])
      .where('deal_id', '=', deal)
      .orderBy('id')
      .execute();
    expect(transitions.map((row) => row.to_state)).toEqual([
      'DRAFT',
      'CREATED',
      'DEPOSITED',
      'FUNDED',
      'NOTARIZED',
      'TAX_NOTICED',
      'TAX_PAID',
      'REGISTERING',
      'SETTLED',
    ]);
    expect(transitions.at(-1)).toEqual({
      to_state: 'SETTLED',
      tx_hash: settleTx,
      actor_id: world.approver,
      evidence_doc: world.document,
    });
    const holder = await db
      .selectFrom('holdings')
      .select('party_id')
      .where('parcel_id', '=', world.parcel)
      .where('valid_to', 'is', null)
      .executeTakeFirstOrThrow();
    expect(holder.party_id).toBe(world.buyer);
  });

  it('skips TAX_NOTICED when the notice exempts both sides', async () => {
    const world = await createWorld(db);
    const deal = await createDeal(db, world);
    await expect(
      advanceDeal(db, deal, 'DEPOSITED', 'FUNDED', 'NOTARIZED', 'TAX_PAID'),
    ).resolves.toBeUndefined();
  });
});
