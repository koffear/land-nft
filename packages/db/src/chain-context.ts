import { type Kysely, type Transaction, sql } from 'kysely';
import type { DB } from './database.generated.js';

export interface ChainContext {
  txHash: string;
  actorId?: string | null;
  evidenceDoc?: string | null;
}

/**
 * Sets what the deal trigger copies into the append-only deal_transitions row. `set_config(..., true)`
 * scopes the values to the current transaction; call it again before each state change.
 */
export async function setChainContext(trx: Transaction<DB>, context: ChainContext): Promise<void> {
  await sql`SELECT
    set_config('app.tx_hash', ${context.txHash}, true),
    set_config('app.actor_id', ${context.actorId ?? ''}, true),
    set_config('app.evidence_doc', ${context.evidenceDoc ?? ''}, true)`.execute(trx);
}

export async function withChainContext<T>(
  db: Kysely<DB>,
  context: ChainContext,
  work: (trx: Transaction<DB>) => Promise<T>,
): Promise<T> {
  return db.transaction().execute(async (trx) => {
    await setChainContext(trx, context);
    return work(trx);
  });
}
