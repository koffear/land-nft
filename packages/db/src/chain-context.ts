import { type Kysely, type Transaction, sql } from 'kysely';
import type { DB } from './database.generated.js';

export interface ChainContext {
  txHash: string;
  actorId?: string;
  evidenceDoc?: string;
}

/**
 * Runs `work` in one transaction with the settings the deal trigger copies into the append-only
 * deal_transitions row. `set_config(..., true)` scopes them to this transaction.
 */
export async function withChainContext<T>(
  db: Kysely<DB>,
  context: ChainContext,
  work: (trx: Transaction<DB>) => Promise<T>,
): Promise<T> {
  return db.transaction().execute(async (trx) => {
    await sql`SELECT
      set_config('app.tx_hash', ${context.txHash}, true),
      set_config('app.actor_id', ${context.actorId ?? ''}, true),
      set_config('app.evidence_doc', ${context.evidenceDoc ?? ''}, true)`.execute(trx);
    return work(trx);
  });
}
