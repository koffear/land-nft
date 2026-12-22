import { type Deployment } from '@land/chain';
import { type DB, createDatabase, migrateToLatest, seedReferenceData } from '@land/db';
import { type DevDatabase, startDevDatabase } from '@land/db/dev';
import { type LocalChain, deployContracts, startChain } from '@land/devstack';
import { type Kysely, sql } from 'kysely';
import {
  http,
  type Address,
  type PublicClient,
  type WalletClient,
  createPublicClient,
  createTestClient,
  createWalletClient,
} from 'viem';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { reconcile } from '../src/reconcile.js';
import { ReorgDetected, syncTo } from '../src/sync.js';
import { LAND_CODE, type Step, createDemoScenario } from './demo-scenario.js';

const TEMPLATE = 'indexer_template';
/** Columns filled from now() or random ids: they differ between two runs by design. */
const VOLATILE_COLUMNS = [
  'id',
  'created_at',
  'updated_at',
  'processed_at',
  'checked_at',
  'bound_at',
  'uploaded_at',
  'at',
  'prev_hash',
  'row_hash',
];
const SNAPSHOT_TIMEOUT_MS = 300_000;

let cluster: DevDatabase;
let chain: LocalChain;
let deployment: Deployment;
let publicClient: PublicClient;
let walletClient: WalletClient;
let databaseCount = 0;
let primary: TestDatabase;
let steps: Step[];
let scenario: ReturnType<typeof createDemoScenario>;
const blockAfterStep: bigint[] = [];

/** The scenario writes as the API would, through land_api; the indexer writes through land_indexer. */
interface TestDatabase {
  app: Kysely<DB>;
  indexer: Kysely<DB>;
}

async function freshDatabase(): Promise<TestDatabase> {
  const name = `indexer_${databaseCount++}`;
  await cluster.create(name, TEMPLATE);
  return {
    app: createDatabase(cluster.urlFor(name), 'land_api'),
    indexer: createDatabase(cluster.urlFor(name), 'land_indexer'),
  };
}

const indexerFor = ({ indexer }: TestDatabase) => ({
  db: indexer,
  client: publicClient,
  deployment,
});
const destroy = async ({ app, indexer }: TestDatabase) => {
  await Promise.all([app.destroy(), indexer.destroy()]);
};

/** Every table as sorted JSON rows without volatile columns. */
async function snapshot(db: Kysely<DB>): Promise<Record<string, string[]>> {
  const tables = await sql<{ table_name: string }>`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'pgmigrations'
    ORDER BY table_name`.execute(db);
  const result: Record<string, string[]> = {};
  for (const { table_name: table } of tables.rows) {
    const rows = await sql<{ row: string }>`
      SELECT (to_jsonb(t) - ${sql.val(VOLATILE_COLUMNS)}::text[])::text AS row FROM ${sql.table(table)} t`.execute(
      db,
    );
    result[table] = rows.rows.map(({ row }) => row).sort();
  }
  return result;
}

beforeAll(async () => {
  [cluster, chain] = await Promise.all([startDevDatabase(), startChain()]);
  await cluster.create(TEMPLATE);
  await migrateToLatest(cluster.urlFor(TEMPLATE));
  const template = createDatabase(cluster.urlFor(TEMPLATE));
  await seedReferenceData(template);
  await template.destroy();
  deployment = await deployContracts(chain.rpcUrl);
  publicClient = createPublicClient({ transport: http(chain.rpcUrl), cacheTime: 0 });
  walletClient = createWalletClient({ transport: http(chain.rpcUrl) });
  const accounts: Address[] = await walletClient.getAddresses();
  const startTime = (await publicClient.getBlock()).timestamp;
  scenario = createDemoScenario(deployment, publicClient, walletClient, accounts, startTime);
  steps = scenario.steps;
  primary = await freshDatabase();
  for (const step of steps) {
    await step.app?.(primary.app);
    await step.chain();
    const head = await publicClient.getBlockNumber();
    blockAfterStep.push(head);
    await syncTo(indexerFor(primary), head);
  }
}, SNAPSHOT_TIMEOUT_MS);

afterAll(async () => {
  await destroy(primary);
  chain.stop();
  await cluster.stop();
});

describe('indexer trên chuỗi và CSDL thật', () => {
  it('phản ánh kịch bản demo vào CSDL', async () => {
    const { ID, actor } = scenario;
    const unmatched = await primary.app
      .selectFrom('reconciliations')
      .select(['entity_id', 'db_value', 'source_value'])
      .where('scope', '=', 'UNMATCHED_EVENT')
      .execute();
    expect(unmatched).toEqual([]);
    const parcel = await primary.app
      .selectFrom('parcels')
      .selectAll()
      .where('land_code', '=', LAND_CODE)
      .executeTakeFirstOrThrow();
    expect(parcel.token_id).toBe('1');
    expect(parcel.record_version).toBe('2');

    const holdings = await primary.app
      .selectFrom('holdings')
      .select(['party_id', 'valid_to'])
      .orderBy('valid_from')
      .execute();
    expect(holdings.map((row) => [row.party_id, row.valid_to === null])).toEqual([
      [ID.seller, false],
      [ID.buyer, true],
    ]);

    const deal = await primary.app.selectFrom('deals').selectAll().executeTakeFirstOrThrow();
    expect(deal.state).toBe('SETTLED');
    expect(deal.onchain_deal_id).toBe('1');
    const transitions = await primary.app
      .selectFrom('deal_transitions')
      .select('to_state')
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

    const payouts = await primary.app
      .selectFrom('payouts')
      .select(['beneficiary', 'amount', 'status'])
      .orderBy('amount')
      .execute();
    expect(payouts).toEqual([
      { beneficiary: 'TREASURY', amount: '15000000', status: 'CONFIRMED' },
      { beneficiary: 'TREASURY', amount: '60000000', status: 'CONFIRMED' },
      { beneficiary: 'SELLER', amount: '3000000000', status: 'CONFIRMED' },
    ]);
    const notices = await primary.app
      .selectFrom('tax_notices')
      .select(['receipt_no', 'paid_at'])
      .orderBy('receipt_no')
      .execute();
    expect(notices.map((row) => [row.receipt_no, row.paid_at !== null])).toEqual([
      ['PAY-2', true],
      ['PAY-3', true],
    ]);

    const seizure = await primary.app
      .selectFrom('restrictions')
      .selectAll()
      .executeTakeFirstOrThrow();
    expect(seizure.imposed_tx).not.toBeNull();
    expect(seizure.lifted_tx).not.toBeNull();
    expect(seizure.lifted_by).toBe(ID.enforcer);

    const current = await primary.app
      .selectFrom('certificates')
      .select('id')
      .where('is_current', '=', true)
      .execute();
    expect(current).toEqual([{ id: ID.newCertificate }]);
    const registration = await primary.app
      .selectFrom('registrations')
      .select('settle_tx')
      .executeTakeFirstOrThrow();
    expect(registration.settle_tx).not.toBeNull();
    const notarization = await primary.app
      .selectFrom('notarizations')
      .select('tx_hash')
      .executeTakeFirstOrThrow();
    expect(notarization.tx_hash).not.toBeNull();
    const change = await primary.app
      .selectFrom('change_requests')
      .selectAll()
      .executeTakeFirstOrThrow();
    expect([change.status, change.approver_id, change.onchain_proposal_id]).toEqual([
      'ONCHAIN_CONFIRMED',
      ID.approver,
      '1',
    ]);
    const locks = await primary.app.selectFrom('bank_locks').select('status').execute();
    expect(locks.map((row) => row.status)).toEqual(['RELEASED', 'RELEASED']);
    const wallets = await primary.app
      .selectFrom('wallets')
      .select('bind_tx')
      .where('address', '=', actor.buyer.toLowerCase())
      .executeTakeFirstOrThrow();
    expect(wallets.bind_tx).not.toBeNull();

    const roleLogs = await primary.app
      .selectFrom('audit_logs')
      .select('action')
      .where('action', '=', 'ROLE_GRANTED')
      .execute();
    expect(roleLogs.length).toBeGreaterThan(0);
  });

  it('xử lý cả giao dịch quyết toán nhiều log trong một transaction CSDL', async () => {
    const { settle_tx: settleTx } = await primary.app
      .selectFrom('registrations')
      .select('settle_tx')
      .executeTakeFirstOrThrow();
    const events = await primary.app
      .selectFrom('chain_events')
      .select(['event_name', 'processed_at'])
      .where('tx_hash', '=', settleTx ?? '')
      .orderBy('log_index')
      .execute();
    const names = events.map((event) => event.event_name);
    // StateChanged(SETTLED) comes before RecordUpdated and Settled inside approveAndSettle (prompt 8.4).
    expect(names.indexOf('StateChanged')).toBeLessThan(names.indexOf('RecordUpdated'));
    expect(names.indexOf('RecordUpdated')).toBeLessThan(names.indexOf('Settled'));
    expect(events.every((event) => event.processed_at !== null)).toBe(true);
  });

  it('chạy lại từ đầu, dừng và tiếp tục theo từng bước cho kết quả y hệt', async () => {
    const replay = await freshDatabase();
    try {
      for (const [index, step] of steps.entries()) {
        await step.app?.(replay.app);
        await syncTo(indexerFor(replay), blockAfterStep[index] ?? 0n);
      }
      expect(await snapshot(replay.app)).toEqual(await snapshot(primary.app));
    } finally {
      await destroy(replay);
    }
  });

  it('đọc lại các khối đã xử lý không đổi gì', async () => {
    const before = await snapshot(primary.app);
    await primary.indexer.deleteFrom('sync_state').execute();
    await syncTo(indexerFor(primary), blockAfterStep.at(-1) ?? 0n);
    const after = await snapshot(primary.app);
    expect(after).toEqual(before);
  });

  it('đối soát không thấy lệch sau kịch bản', async () => {
    expect(await reconcile(indexerFor(primary), blockAfterStep.at(-1) ?? 0n)).toBe(0);
  });

  it('ghi UNMATCHED_EVENT cho lệnh gọi thẳng hợp đồng và chạy tiếp', async () => {
    const { identity, actor } = scenario;
    const stranger = (await walletClient.getAddresses())[15];
    if (stranger === undefined) throw new Error('Thiếu tài khoản Hardhat số 15');
    const validUntil = (await publicClient.getBlock()).timestamp + 86_400n;
    const hash = await identity.write.register(
      [`0x${'ab'.repeat(32)}`, stranger, validUntil, true],
      { account: actor.officer, chain: null },
    );
    await publicClient.waitForTransactionReceipt({ hash });
    await syncTo(indexerFor(primary), await publicClient.getBlockNumber());
    const unmatched = await primary.app
      .selectFrom('reconciliations')
      .select(['source_value', 'matched'])
      .where('scope', '=', 'UNMATCHED_EVENT')
      .execute();
    expect(unmatched).toEqual([{ source_value: 'IdentityRegistered', matched: false }]);
  });

  it('phát hiện lệch khối và dừng', async () => {
    const testClient = createTestClient({ mode: 'hardhat', transport: http(chain.rpcUrl) });
    const snapshotId = await testClient.snapshot();
    await testClient.mine({ blocks: 1 });
    await syncTo(indexerFor(primary), await publicClient.getBlockNumber());
    await testClient.revert({ id: snapshotId });
    await testClient.increaseTime({ seconds: 60 });
    await testClient.mine({ blocks: 1 });
    await expect(
      syncTo(indexerFor(primary), await publicClient.getBlockNumber()),
    ).rejects.toBeInstanceOf(ReorgDetected);
  });
});
