import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { withChainContext } from '../../src/chain-context.js';
import {
  advanceDeal,
  bytes32,
  createDeal,
  createWorld,
  daysFromNow,
  insertDraftDeal,
  insertRegistration,
  insertRestriction,
  txHash,
} from '../fixtures.js';
import { createTestDatabase, expectViolation } from '../test-database.js';

const { db } = await createTestDatabase();
afterAll(() => db.destroy());

describe('rule 4: officer differs from approver on registrations', () => {
  it('rejects a registration approved by the officer who submitted it', async () => {
    const world = await createWorld(db);
    const deal = await createDeal(db, world);
    const registration = await insertRegistration(db, world, deal);
    await expectViolation(
      db
        .updateTable('registrations')
        .set({ approver_id: world.officer })
        .where('id', '=', registration)
        .execute(),
      'registrations_approver_differs',
    );
  });
});

describe('rule 6: one locked deal per parcel', () => {
  it('rejects a second deposited deal on the same parcel until the first closes', async () => {
    const world = await createWorld(db);
    const first = await createDeal(db, world);
    await advanceDeal(db, first, 'DEPOSITED');
    const second = await createDeal(db, world);
    await expectViolation(advanceDeal(db, second, 'DEPOSITED'), 'deals_one_locked_per_parcel');
    await advanceDeal(db, first, 'REFUNDED');
    await expect(advanceDeal(db, second, 'DEPOSITED')).resolves.toBeUndefined();
  });
});

describe('rule 7: deal amounts, dates, terms and mortgage release', () => {
  it('needs 0 < deposit <= price', async () => {
    const world = await createWorld(db);
    await expectViolation(
      insertDraftDeal(db, world, { deposit: '0' }),
      'deals_deposit_within_price',
    );
    await expectViolation(
      insertDraftDeal(db, world, { price: '100', deposit: '101' }),
      'deals_deposit_within_price',
    );
    await expect(insertDraftDeal(db, world, { price: '100', deposit: '100' })).resolves.toBeTypeOf(
      'string',
    );
  });

  it('needs fund_by before notarize_by', async () => {
    const world = await createWorld(db);
    const day = daysFromNow(10);
    await expectViolation(
      insertDraftDeal(db, world, { fund_by: day, notarize_by: day }),
      'deals_fund_before_notarize',
    );
  });

  it('needs terms document and hash once the deal leaves DRAFT', async () => {
    const world = await createWorld(db);
    const deal = await insertDraftDeal(db, world);
    await expectViolation(advanceDeal(db, deal, 'CREATED'), 'deals_terms_after_draft');
  });

  it('records payoff, release document and release tx together', async () => {
    const world = await createWorld(db);
    await expectViolation(
      insertDraftDeal(db, world, { lender_payoff: '1000000000' }),
      'deals_release_complete',
    );
    await expectViolation(
      insertDraftDeal(db, world, { lender_payoff: '1000000000', release_doc: world.document }),
      'deals_release_complete',
    );
    await expect(
      insertDraftDeal(db, world, {
        lender_payoff: '1000000000',
        release_doc: world.document,
        release_tx: txHash(),
      }),
    ).resolves.toBeTypeOf('string');
  });
});

describe('rule 8: state transitions', () => {
  it('follows only the LandEscrow table', async () => {
    const world = await createWorld(db);
    const deal = await createDeal(db, world);
    await expectViolation(advanceDeal(db, deal, 'FUNDED'), 'deals_state_transition');
    await expectViolation(advanceDeal(db, deal, 'SETTLED'), 'deals_state_transition');
    await advanceDeal(db, deal, 'DEPOSITED', 'FUNDED', 'NOTARIZED', 'TAX_PAID', 'REGISTERING');
    await expectViolation(advanceDeal(db, deal, 'DISPUTED'), 'deals_state_transition');
    await advanceDeal(db, deal, 'REFUNDED');
    await expectViolation(advanceDeal(db, deal, 'CREATED'), 'deals_state_transition');
  });

  it('starts only at DRAFT or CREATED', async () => {
    const world = await createWorld(db);
    await expectViolation(
      withChainContext(db, { txHash: txHash() }, (trx) =>
        trx
          .insertInto('deals')
          .values({
            parcel_id: world.parcel,
            price: '10',
            deposit: '1',
            fund_by: daysFromNow(1),
            notarize_by: daysFromNow(2),
            terms_doc: world.document,
            terms_hash: bytes32(),
            state: 'FUNDED',
            created_by: world.officer,
          })
          .execute(),
      ),
      'deals_state_transition',
    );
  });

  it('returns from a dispute only to the interrupted state or REFUNDED', async () => {
    const world = await createWorld(db);
    const deal = await createDeal(db, world);
    await advanceDeal(db, deal, 'DEPOSITED', 'FUNDED', 'DISPUTED');
    const disputed = await db
      .selectFrom('deals')
      .select('state_before_dispute')
      .where('id', '=', deal)
      .executeTakeFirstOrThrow();
    expect(disputed.state_before_dispute).toBe('FUNDED');
    await expectViolation(advanceDeal(db, deal, 'NOTARIZED'), 'deals_dispute_resolution');
    await expectViolation(advanceDeal(db, deal, 'DEPOSITED'), 'deals_dispute_resolution');
    await advanceDeal(db, deal, 'FUNDED');
    const resumed = await db
      .selectFrom('deals')
      .select('state_before_dispute')
      .where('id', '=', deal)
      .executeTakeFirstOrThrow();
    expect(resumed.state_before_dispute).toBeNull();
    await advanceDeal(db, deal, 'DISPUTED', 'REFUNDED');
  });

  it('changes state only inside an indexed chain transaction', async () => {
    const world = await createWorld(db);
    const deal = await insertDraftDeal(db, world);
    await expectViolation(
      db
        .updateTable('deals')
        .set({ state: 'CREATED', terms_doc: world.document, terms_hash: bytes32() })
        .where('id', '=', deal)
        .execute(),
      'deals_state_needs_tx',
    );
  });
});

describe('rule 9: entering DEPOSITED and SETTLED', () => {
  it('waits for every required consent', async () => {
    const world = await createWorld(db);
    const deal = await createDeal(db, world);
    await db
      .insertInto('deal_parties')
      .values({ deal_id: deal, party_id: world.seller, role: 'CO_HOLDER', must_consent: true })
      .execute();
    await expectViolation(advanceDeal(db, deal, 'DEPOSITED'), 'deals_deposit_needs_consent');
    await db
      .updateTable('deal_parties')
      .set({ consented_at: new Date() })
      .where('deal_id', '=', deal)
      .execute();
    await expect(advanceDeal(db, deal, 'DEPOSITED')).resolves.toBeUndefined();
  });

  it('refuses a parcel with an open blocking restriction, but not a planning warning', async () => {
    const world = await createWorld(db);
    await insertRestriction(db, world, { kind: 'INFO_PLANNING' });
    const seizure = await insertRestriction(db, world, { kind: 'SEIZURE' });
    const deal = await createDeal(db, world);
    await expectViolation(advanceDeal(db, deal, 'DEPOSITED'), 'deals_deposit_on_blocked_parcel');
    await db
      .updateTable('restrictions')
      .set({ lifted_at: new Date(), lift_basis_doc: world.document })
      .where('id', '=', seizure)
      .execute();
    await expect(advanceDeal(db, deal, 'DEPOSITED')).resolves.toBeUndefined();
  });

  it('settles only after the registration is REGISTERED', async () => {
    const world = await createWorld(db);
    const deal = await createDeal(db, world);
    await advanceDeal(db, deal, 'DEPOSITED', 'FUNDED', 'NOTARIZED', 'TAX_PAID', 'REGISTERING');
    await expectViolation(advanceDeal(db, deal, 'SETTLED'), 'deals_settle_needs_registration');
  });
});

describe('rule 10: registration outcome', () => {
  it('needs approver, cadastral entry and time when REGISTERED, and a reason when REJECTED', async () => {
    const world = await createWorld(db);
    const registration = await insertRegistration(db, world, await createDeal(db, world));
    const update = db.updateTable('registrations').where('id', '=', registration);
    await expectViolation(
      update
        .set({ result: 'REGISTERED', approver_id: world.approver, registered_at: new Date() })
        .execute(),
      'registrations_registered_complete',
    );
    await expectViolation(
      update.set({ result: 'REJECTED' }).execute(),
      'registrations_rejected_has_reason',
    );
    await expect(
      update
        .set({
          result: 'REGISTERED',
          approver_id: world.approver,
          cadastral_entry_no: 'SĐC-0001',
          registered_at: new Date(),
        })
        .execute(),
    ).resolves.toBeDefined();
  });
});

describe('rule 11: tax notices', () => {
  it('needs an exemption reason for zero tax and records payment with its receipt', async () => {
    const world = await createWorld(db);
    const deal = await createDeal(db, world);
    const notice = (obligation: 'PIT' | 'REGISTRATION_FEE' | 'OTHER') => ({
      deal_id: deal,
      tax_org_id: world.taxOffice,
      obligation,
      payer_role: 'SELLER' as const,
      notice_no: `TB-${randomUUID()}`,
      document_id: world.document,
      due_date: '2027-01-31',
    });
    await expectViolation(
      db
        .insertInto('tax_notices')
        .values({ ...notice('PIT'), amount: '0' })
        .execute(),
      'tax_notices_zero_needs_exemption',
    );
    await expect(
      db
        .insertInto('tax_notices')
        .values({ ...notice('PIT'), amount: '0', exemption_reason: 'Nhà ở duy nhất' })
        .execute(),
    ).resolves.toBeDefined();
    await expectViolation(
      db
        .insertInto('tax_notices')
        .values({ ...notice('REGISTRATION_FEE'), amount: '15000000', paid_at: new Date() })
        .execute(),
      'tax_notices_payment_complete',
    );
  });
});
