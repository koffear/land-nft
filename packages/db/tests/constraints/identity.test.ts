import { afterAll, describe, expect, it } from 'vitest';
import {
  bytes32,
  insertDocument,
  insertOrganization,
  insertParty,
  insertUser,
  insertWallet,
  walletAddress,
} from '../fixtures.js';
import { createTestDatabase, expectViolation } from '../test-database.js';

const { db } = await createTestDatabase();
afterAll(() => db.destroy());

const FIFTY_MIB = 50 * 1024 * 1024;

describe('rule 2: wallets', () => {
  it('allows one current wallet per person; a replaced wallet no longer counts', async () => {
    const party = await insertParty(db);
    const first = await insertWallet(db, { party_id: party });
    await expectViolation(insertWallet(db, { party_id: party }), 'wallets_one_current_per_party');
    await db.updateTable('wallets').set({ is_current: false }).where('id', '=', first).execute();
    await expect(insertWallet(db, { party_id: party })).resolves.toBeTypeOf('string');
  });

  it('allows one current wallet per officer within one organization', async () => {
    const organization = await insertOrganization(db);
    const staff = await insertUser(db);
    await insertWallet(db, { organization_id: organization, staff_user_id: staff });
    await expectViolation(
      insertWallet(db, { organization_id: organization, staff_user_id: staff }),
      'wallets_one_current_per_staff_in_org',
    );
    const other = await insertOrganization(db);
    await expect(
      insertWallet(db, { organization_id: other, staff_user_id: staff }),
    ).resolves.toBeTypeOf('string');
  });

  it('belongs to a person or an organization, never both or neither', async () => {
    const party = await insertParty(db);
    const organization = await insertOrganization(db);
    await expectViolation(
      insertWallet(db, { party_id: party, organization_id: organization }),
      'wallets_owner_is_party_xor_organization',
    );
    await expectViolation(insertWallet(db, {}), 'wallets_owner_is_party_xor_organization');
  });

  it('needs an organization when it belongs to an officer', async () => {
    const party = await insertParty(db);
    const staff = await insertUser(db);
    await expectViolation(
      insertWallet(db, { party_id: party, staff_user_id: staff }),
      'wallets_staff_needs_organization',
    );
  });

  it('stores addresses in lowercase only', async () => {
    const party = await insertParty(db);
    const mixedCase = walletAddress().replace(/[a-f]/, (letter) => letter.toUpperCase());
    await expectViolation(
      insertWallet(db, { party_id: party, address: mixedCase }),
      'evm_address_lowercase',
    );
  });
});

describe('rule 12: documents and hashes', () => {
  it('needs an encryption key id for personal data', async () => {
    const user = await insertUser(db);
    await expectViolation(
      insertDocument(db, user, { contains_personal_data: true }),
      'documents_personal_data_encrypted',
    );
    await expect(
      insertDocument(db, user, { contains_personal_data: true, key_id: 'kms/test-key' }),
    ).resolves.toBeTypeOf('string');
  });

  it('accepts 1 byte to 50 MiB', async () => {
    const user = await insertUser(db);
    await expectViolation(insertDocument(db, user, { size_bytes: 0 }), 'documents_size_limit');
    await expectViolation(
      insertDocument(db, user, { size_bytes: FIFTY_MIB + 1 }),
      'documents_size_limit',
    );
    await expect(insertDocument(db, user, { size_bytes: FIFTY_MIB })).resolves.toBeTypeOf('string');
    await expect(insertDocument(db, user, { size_bytes: 1 })).resolves.toBeTypeOf('string');
  });

  it('rejects hashes that are not exactly 32 bytes', async () => {
    const user = await insertUser(db);
    await expectViolation(
      insertDocument(db, user, { content_hash: bytes32().subarray(1) }),
      'bytes32_length',
    );
    await expectViolation(
      db
        .insertInto('parties')
        .values({
          kind: 'CITIZEN',
          identity_ref: Buffer.concat([bytes32(), Buffer.from([0])]),
          full_name_enc: bytes32(),
          id_number_enc: bytes32(),
          id_number_hmac: bytes32(),
          can_receive_land: true,
        })
        .execute(),
      'bytes32_length',
    );
  });
});
