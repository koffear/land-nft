import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class TxRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Success is shown only once the indexer has applied the events (prompt 8.1 step 5). */
  async indexed(chainId: number, txHash: string): Promise<{ seen: boolean; processed: boolean }> {
    const rows = await this.db
      .selectFrom('chain_events')
      .select('processed_at')
      .where('chain_id', '=', String(chainId))
      .where('tx_hash', '=', txHash)
      .execute();
    return {
      seen: rows.length > 0,
      processed: rows.length > 0 && rows.every((row) => row.processed_at !== null),
    };
  }
}
