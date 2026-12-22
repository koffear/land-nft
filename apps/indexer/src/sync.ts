import {
  CONTRACT_NAMES,
  type DeployedContract,
  type Deployment,
  identityRegistryAbi,
  landEscrowAbi,
  landRegistryAbi,
  vndSettlementTokenAbi,
} from '@land/chain';
import type { DB, Json } from '@land/db';
import { type Kysely, type Transaction } from 'kysely';
import { BlockNotFoundError, type Hex, type Log, type PublicClient, decodeEventLog } from 'viem';
import { EVENT_TABLE } from './event-table.js';
import { type EventContext, type Handler, Unmatched, lower } from './handlers/context.js';
import type { Ignored } from './handlers/event-types.js';

/** Many RPC providers cap eth_getLogs ranges; this stays under the common limits. */
const MAX_BLOCK_RANGE = 2_000n;
const SECONDS_TO_MS = 1000;
/** SQLSTATE class 23: integrity constraint violation, a data conflict that retrying cannot fix. */
const INTEGRITY_VIOLATION_CLASS = '23';

const ABIS = {
  IdentityRegistry: identityRegistryAbi,
  LandRegistry: landRegistryAbi,
  VNDSettlementToken: vndSettlementTokenAbi,
  LandEscrow: landEscrowAbi,
} satisfies Record<DeployedContract, unknown>;

export class ReorgDetected extends Error {
  constructor(block: bigint, stored: string, actual: string | null) {
    super(
      `Khối ${block} đã đổi hash (CSDL ${stored}, chuỗi ${actual ?? 'không có'}); dừng indexer, xem RUNBOOK.md`,
    );
  }
}

export interface Indexer {
  db: Kysely<DB>;
  client: PublicClient;
  deployment: Deployment;
}

interface ChainLog {
  contract: DeployedContract;
  log: Log<bigint, number, false>;
  eventName: string;
  args: unknown;
}

function toJson(value: unknown): Json {
  return JSON.parse(
    JSON.stringify(value, (_key, item: unknown) =>
      typeof item === 'bigint' ? item.toString() : item,
    ),
  ) as Json;
}

function isIgnored(entry: Handler<never> | Ignored): entry is Ignored {
  return 'ignored' in entry;
}

async function applyLog(
  context: EventContext,
  { contract, eventName, args }: ChainLog,
): Promise<Unmatched | undefined> {
  const table: Record<string, Handler<never> | Ignored> = EVENT_TABLE[contract];
  const entry = table[eventName];
  if (entry === undefined)
    return new Unmatched(`${contract}.${eventName} không có trong bảng sự kiện`);
  if (isIgnored(entry)) return undefined;
  // The table is typed per event (event-table.ts); decodeEventLog gave the args of this very event.
  return (entry as Handler<unknown>)(context, args);
}

async function storeEvents(
  trx: Transaction<DB>,
  indexer: Indexer,
  logs: ChainLog[],
  blockTime: Date,
) {
  const inserted = await trx
    .insertInto('chain_events')
    .values(
      logs.map(({ log, eventName, args }) => ({
        chain_id: indexer.deployment.chainId,
        tx_hash: log.transactionHash,
        log_index: log.logIndex,
        contract: lower(log.address),
        event_name: eventName,
        args: toJson(args),
        block_number: log.blockNumber.toString(),
        block_hash: log.blockHash,
        block_time: blockTime,
      })),
    )
    .onConflict((conflict) => conflict.columns(['chain_id', 'tx_hash', 'log_index']).doNothing())
    .returning('log_index')
    .execute();
  return inserted.length;
}

async function reportUnmatched(
  trx: Transaction<DB>,
  txHash: Hex,
  logIndex: number,
  eventName: string,
  reason: string,
) {
  await trx
    .insertInto('reconciliations')
    .values({
      scope: 'UNMATCHED_EVENT',
      entity_id: `${txHash}:${logIndex}`,
      db_value: reason,
      source_value: eventName,
      matched: false,
    })
    .execute();
}

/** All logs of one chain transaction in one DB transaction, in logIndex order (prompt 8.3, 8.4). */
async function processTransaction(
  indexer: Indexer,
  txHash: Hex,
  logs: ChainLog[],
  blockTime: Date,
): Promise<void> {
  const contextBase = {
    chainId: indexer.deployment.chainId,
    txHash,
    blockTime,
    contracts: indexer.deployment.contracts,
  };
  try {
    await indexer.db.transaction().execute(async (trx) => {
      if ((await storeEvents(trx, indexer, logs, blockTime)) === 0) return;
      for (const chainLog of logs) {
        const outcome = await applyLog(
          { ...contextBase, trx, logIndex: chainLog.log.logIndex },
          chainLog,
        );
        if (outcome) {
          await reportUnmatched(
            trx,
            txHash,
            chainLog.log.logIndex,
            chainLog.eventName,
            outcome.reason,
          );
        }
      }
      await trx
        .updateTable('chain_events')
        .set({ processed_at: new Date() })
        .where('chain_id', '=', String(indexer.deployment.chainId))
        .where('tx_hash', '=', txHash)
        .execute();
    });
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !('code' in error) ||
      !String(error.code).startsWith(INTEGRITY_VIOLATION_CLASS)
    )
      throw error;
    const reason = `${String(error.code)}: ${error.message}`;
    // The chain is the source of truth: keep the events unprocessed and report, never half-apply.
    await indexer.db.transaction().execute(async (trx) => {
      await storeEvents(trx, indexer, logs, blockTime);
      await reportUnmatched(trx, txHash, logs[0]?.log.logIndex ?? 0, 'TRANSACTION', reason);
    });
  }
}

function decodeLog(deployment: Deployment, log: Log<bigint, number, false>): ChainLog {
  const contract = CONTRACT_NAMES.find(
    (name) => lower(deployment.contracts[name]) === lower(log.address),
  );
  if (!contract) throw new Error(`Log từ địa chỉ lạ ${log.address}`);
  const { eventName, args } = decodeEventLog({
    abi: ABIS[contract],
    data: log.data,
    topics: log.topics,
  });
  return { contract, log, eventName, args };
}

async function readCursor(indexer: Indexer): Promise<bigint> {
  const { db, client, deployment } = indexer;
  const cursor = await db
    .selectFrom('sync_state')
    .select(['last_block', 'last_block_hash'])
    .where('chain_id', '=', String(deployment.chainId))
    .where('contract', '=', lower(deployment.contracts.LandEscrow))
    .executeTakeFirst();
  if (!cursor) return deployment.startBlock;
  const block = BigInt(cursor.last_block);
  const actual = await client.getBlock({ blockNumber: block }).then(
    (found) => found.hash,
    (error: unknown) => {
      // A missing block after a chain reset is a reorg too; any other RPC error stops the run.
      if (error instanceof BlockNotFoundError) return null;
      throw error;
    },
  );
  if (actual !== cursor.last_block_hash)
    throw new ReorgDetected(block, cursor.last_block_hash, actual);
  return block + 1n;
}

async function saveCursor(indexer: Indexer, block: bigint, hash: Hex): Promise<void> {
  await indexer.db
    .insertInto('sync_state')
    .values(
      CONTRACT_NAMES.map((name) => ({
        chain_id: indexer.deployment.chainId,
        contract: lower(indexer.deployment.contracts[name]),
        last_block: block.toString(),
        last_block_hash: hash,
        updated_at: new Date(),
      })),
    )
    .onConflict((conflict) =>
      conflict.columns(['chain_id', 'contract']).doUpdateSet((eb) => ({
        last_block: eb.ref('excluded.last_block'),
        last_block_hash: eb.ref('excluded.last_block_hash'),
        updated_at: eb.ref('excluded.updated_at'),
      })),
    )
    .execute();
}

/** Indexes from the stored cursor up to `head`; returns the number of chain transactions applied. */
export async function syncTo(indexer: Indexer, head: bigint): Promise<number> {
  const { client, deployment } = indexer;
  let processed = 0;
  for (let from = await readCursor(indexer); from <= head; from += MAX_BLOCK_RANGE) {
    const to = from + MAX_BLOCK_RANGE - 1n < head ? from + MAX_BLOCK_RANGE - 1n : head;
    const logs = await client.getLogs({
      address: CONTRACT_NAMES.map((name) => deployment.contracts[name]),
      fromBlock: from,
      toBlock: to,
    });
    const byTx = new Map<Hex, ChainLog[]>();
    for (const log of logs.toSorted(
      (a, b) => Number(a.blockNumber - b.blockNumber) || a.logIndex - b.logIndex,
    )) {
      byTx.set(log.transactionHash, [
        ...(byTx.get(log.transactionHash) ?? []),
        decodeLog(deployment, log),
      ]);
    }
    const blockTimes = new Map<bigint, Date>();
    for (const [txHash, txLogs] of byTx) {
      const blockNumber = txLogs[0]?.log.blockNumber ?? to;
      let blockTime = blockTimes.get(blockNumber);
      if (!blockTime) {
        blockTime = new Date(
          Number((await client.getBlock({ blockNumber })).timestamp) * SECONDS_TO_MS,
        );
        blockTimes.set(blockNumber, blockTime);
      }
      await processTransaction(indexer, txHash, txLogs, blockTime);
      processed += 1;
    }
    await saveCursor(indexer, to, (await client.getBlock({ blockNumber: to })).hash);
  }
  return processed;
}
