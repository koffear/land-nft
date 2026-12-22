import type { Holding } from '@land/domain';
import type { EventContext } from './context.js';

/** Closes the current holders and opens the new ones at the block time, in the event's transaction. */
export async function replaceHoldings(
  context: EventContext,
  parcelId: string,
  holding: Holding,
): Promise<void> {
  await context.trx
    .updateTable('holdings')
    .set({ valid_to: context.blockTime })
    .where('parcel_id', '=', parcelId)
    .where('valid_to', 'is', null)
    .execute();
  await context.trx
    .insertInto('holdings')
    .values(
      holding.holders.map((holder) => ({
        parcel_id: parcelId,
        party_id: holder.partyId,
        is_representative: holder.representative,
        form: holding.form,
        share: holder.share ?? null,
        valid_from: context.blockTime,
        tx_hash: context.txHash,
      })),
    )
    .execute();
}
