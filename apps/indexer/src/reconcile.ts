import { landRegistryAbi, vndSettlementTokenAbi } from '@land/chain';
import { RESTRICTION_FLAGS } from '@land/domain';
import { sql } from 'kysely';
import { bytesToHex } from 'viem';
import type { Indexer } from './sync.js';

type Scope = 'HOLDER' | 'RESTRICTION' | 'BANK_BALANCE' | 'RECORD_HASH';

interface Comparison {
  scope: Scope;
  entityId: string;
  dbValue: string | null;
  sourceValue: string;
}

async function compareParcels(
  { db, client, deployment }: Indexer,
  blockNumber: bigint,
): Promise<Comparison[]> {
  const parcels = await db
    .selectFrom('parcels')
    .select(['id', 'token_id', 'record_hash'])
    .where('status', '=', 'ACTIVE')
    .where('token_id', 'is not', null)
    .execute();
  const comparisons: Comparison[] = [];
  for (const parcel of parcels) {
    const tokenId = BigInt(parcel.token_id ?? 0);
    const registry = { address: deployment.contracts.LandRegistry, abi: landRegistryAbi } as const;
    const [owner, onchain] = await Promise.all([
      client.readContract({ ...registry, functionName: 'ownerOf', args: [tokenId], blockNumber }),
      client.readContract({ ...registry, functionName: 'parcelOf', args: [tokenId], blockNumber }),
    ]);
    const holder = await db
      .selectFrom('holdings')
      .innerJoin('wallets', 'wallets.party_id', 'holdings.party_id')
      .select('wallets.address')
      .where('holdings.parcel_id', '=', parcel.id)
      .where('holdings.valid_to', 'is', null)
      .where('holdings.is_representative', '=', true)
      .where('wallets.is_current', '=', true)
      .executeTakeFirst();
    // Imposed on chain means imposed_tx is set; a row without it is still waiting for its event.
    const open = await db
      .selectFrom('restrictions')
      .select('kind')
      .where('parcel_id', '=', parcel.id)
      .where('imposed_tx', 'is not', null)
      .where('lifted_at', 'is', null)
      .execute();
    const mask = open.reduce((bits, { kind }) => bits | RESTRICTION_FLAGS[kind], 0);
    comparisons.push(
      {
        scope: 'HOLDER',
        entityId: parcel.id,
        dbValue: holder?.address ?? null,
        sourceValue: owner.toLowerCase(),
      },
      {
        scope: 'RESTRICTION',
        entityId: parcel.id,
        dbValue: String(mask),
        sourceValue: String(onchain.restrictions),
      },
      {
        scope: 'RECORD_HASH',
        entityId: parcel.id,
        dbValue: parcel.record_hash ? bytesToHex(parcel.record_hash) : null,
        sourceValue: onchain.recordHash,
      },
    );
  }
  return comparisons;
}

/** Receipts in circulation must equal funds frozen at the bank minus funds already paid out. */
async function compareBankBalance(
  { db, client, deployment }: Indexer,
  blockNumber: bigint,
): Promise<Comparison> {
  const supply = await client.readContract({
    address: deployment.contracts.VNDSettlementToken,
    abi: vndSettlementTokenAbi,
    functionName: 'totalSupply',
    blockNumber,
  });
  const { frozen } = await db
    .selectFrom('bank_locks')
    .select(sql<string>`coalesce(sum(amount), 0)::text`.as('frozen'))
    .where('lock_tx', 'is not', null)
    .executeTakeFirstOrThrow();
  const { paid } = await db
    .selectFrom('payouts')
    .select(sql<string>`coalesce(sum(amount), 0)::text`.as('paid'))
    .where('burn_tx', 'is not', null)
    .executeTakeFirstOrThrow();
  return {
    scope: 'BANK_BALANCE',
    entityId: deployment.contracts.VNDSettlementToken.toLowerCase(),
    dbValue: (BigInt(frozen) - BigInt(paid)).toString(),
    sourceValue: supply.toString(),
  };
}

/**
 * Writes one row per check and returns how many differ. Reports only; never corrects (prompt 8.5).
 * Reads the chain at `syncedBlock`, the block the database reflects, so blocks mined meanwhile are not reported as drift.
 */
export async function reconcile(indexer: Indexer, syncedBlock: bigint): Promise<number> {
  const comparisons = [
    ...(await compareParcels(indexer, syncedBlock)),
    await compareBankBalance(indexer, syncedBlock),
  ];
  await indexer.db
    .insertInto('reconciliations')
    .values(
      comparisons.map(({ scope, entityId, dbValue, sourceValue }) => ({
        scope,
        entity_id: entityId,
        db_value: dbValue,
        source_value: sourceValue,
        matched: dbValue === sourceValue,
      })),
    )
    .execute();
  return comparisons.filter(({ dbValue, sourceValue }) => dbValue !== sourceValue).length;
}
