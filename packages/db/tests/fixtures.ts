import { randomBytes, randomUUID } from 'node:crypto';
import type { Insertable, Kysely } from 'kysely';
import { withChainContext } from '../src/chain-context.js';
import type {
  DB,
  DealState,
  Deals,
  Documents,
  Holdings,
  OrganizationKind,
  Restrictions,
  Wallets,
} from '../src/database.generated.js';

const DAY_MS = 86_400_000;
const FUND_DAYS = 7;
const NOTARIZE_DAYS = 30;

export const bytes32 = () => randomBytes(32);
export const txHash = () => `0x${randomBytes(32).toString('hex')}`;
export const walletAddress = () => `0x${randomBytes(20).toString('hex')}`;
export const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);

export async function insertOrganization(db: Kysely<DB>, kind: OrganizationKind = 'LAND_OFFICE') {
  const row = await db
    .insertInto('organizations')
    .values({ kind, name: `Tổ chức mẫu ${kind}` })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

export async function insertUser(db: Kysely<DB>, displayName = 'Người dùng mẫu') {
  const row = await db
    .insertInto('users')
    .values({ display_name: displayName, status: 'ACTIVE' })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

export function insertDocument(
  db: Kysely<DB>,
  uploadedBy: string,
  overrides: Partial<Insertable<Documents>> = {},
) {
  return db
    .insertInto('documents')
    .values({
      kind: 'LEGAL_BASIS',
      storage_uri: `ipfs://${randomUUID()}`,
      content_hash: bytes32(),
      salt: bytes32(),
      mime: 'application/pdf',
      size_bytes: 1024,
      contains_personal_data: false,
      uploaded_by: uploadedBy,
      ...overrides,
    })
    .returning('id')
    .executeTakeFirstOrThrow()
    .then((row) => row.id);
}

export async function insertParty(db: Kysely<DB>) {
  const row = await db
    .insertInto('parties')
    .values({
      kind: 'CITIZEN',
      identity_ref: bytes32(),
      full_name_enc: randomBytes(16),
      id_number_enc: randomBytes(16),
      id_number_hmac: bytes32(),
      can_receive_land: true,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

export function insertWallet(db: Kysely<DB>, owner: Partial<Insertable<Wallets>>) {
  return db
    .insertInto('wallets')
    .values({ address: walletAddress(), custody: 'SELF', ...owner })
    .returning('id')
    .executeTakeFirstOrThrow()
    .then((row) => row.id);
}

export function insertParcel(db: Kysely<DB>, landCode = `LC-${randomUUID()}`) {
  return db
    .insertInto('parcels')
    .values({
      land_code: landCode,
      province_code: '01',
      commune_code: '00001',
      map_sheet_no: '12',
      parcel_no: '345',
      area_m2: '120.00',
      land_use_code: 'ODT',
    })
    .returning('id')
    .executeTakeFirstOrThrow()
    .then((row) => row.id);
}

export function insertHolding(db: Kysely<DB>, values: Omit<Insertable<Holdings>, 'valid_from'>) {
  return db
    .insertInto('holdings')
    .values({ valid_from: new Date(), ...values })
    .returning('id')
    .executeTakeFirstOrThrow()
    .then((row) => row.id);
}

/** People, organizations, a document and a parcel: enough for any deal or restriction row. */
export async function createWorld(db: Kysely<DB>) {
  const officer = await insertUser(db, 'Cán bộ mẫu');
  const approver = await insertUser(db, 'Người duyệt mẫu');
  return {
    officer,
    approver,
    landOffice: await insertOrganization(db, 'LAND_OFFICE'),
    enforcement: await insertOrganization(db, 'COURT_ENFORCEMENT'),
    bank: await insertOrganization(db, 'BANK'),
    taxOffice: await insertOrganization(db, 'TAX'),
    document: await insertDocument(db, officer),
    seller: await insertParty(db),
    buyer: await insertParty(db),
    parcel: await insertParcel(db),
  };
}

export type World = Awaited<ReturnType<typeof createWorld>>;

export function insertRestriction(
  db: Kysely<DB>,
  world: World,
  values: Partial<Insertable<Restrictions>> & Pick<Insertable<Restrictions>, 'kind'>,
) {
  return db
    .insertInto('restrictions')
    .values({
      parcel_id: world.parcel,
      basis_no: `QĐ-${randomUUID()}`,
      basis_doc: world.document,
      issued_by: world.enforcement,
      imposed_at: new Date(),
      imposed_by: world.officer,
      ...values,
    })
    .returning('id')
    .executeTakeFirstOrThrow()
    .then((row) => row.id);
}

export function insertDraftDeal(
  db: Kysely<DB>,
  world: World,
  overrides: Partial<Insertable<Deals>> = {},
) {
  return db
    .insertInto('deals')
    .values({
      parcel_id: world.parcel,
      price: '3000000000',
      deposit: '300000000',
      fund_by: daysFromNow(FUND_DAYS),
      notarize_by: daysFromNow(NOTARIZE_DAYS),
      created_by: world.officer,
      ...overrides,
    })
    .returning('id')
    .executeTakeFirstOrThrow()
    .then((row) => row.id);
}

/** Moves a deal one state at a time, each as its own indexed chain transaction. */
export async function advanceDeal(db: Kysely<DB>, dealId: string, ...states: DealState[]) {
  for (const state of states) {
    await withChainContext(db, { txHash: txHash() }, (trx) =>
      trx.updateTable('deals').set({ state }).where('id', '=', dealId).execute(),
    );
  }
}

/** A deal at CREATED with its terms, as the indexer writes it after DealCreated. */
export async function createDeal(
  db: Kysely<DB>,
  world: World,
  overrides: Partial<Insertable<Deals>> = {},
) {
  const dealId = await insertDraftDeal(db, world, overrides);
  await withChainContext(db, { txHash: txHash() }, (trx) =>
    trx
      .updateTable('deals')
      .set({ state: 'CREATED', terms_doc: world.document, terms_hash: bytes32() })
      .where('id', '=', dealId)
      .execute(),
  );
  return dealId;
}

export function insertRegistration(db: Kysely<DB>, world: World, dealId: string) {
  return db
    .insertInto('registrations')
    .values({
      deal_id: dealId,
      land_office_id: world.landOffice,
      dossier_no: `HS-${randomUUID()}`,
      submitted_at: new Date(),
      officer_id: world.officer,
    })
    .returning('id')
    .executeTakeFirstOrThrow()
    .then((row) => row.id);
}
