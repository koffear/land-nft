import type { DB } from '@land/db';
import { Inject, Injectable } from '@nestjs/common';
import type { Insertable } from 'kysely';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class RestrictionsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  parcelToken(parcelId: string) {
    return this.db
      .selectFrom('parcels')
      .select(['id', 'token_id'])
      .where('id', '=', parcelId)
      .where('status', '=', 'ACTIVE')
      .executeTakeFirst();
  }

  /** Written before the chain call: the database blocks trading at once, the lift waits for the event (prompt 8.4). */
  async insert(values: Insertable<DB['restrictions']>): Promise<string> {
    return (
      await this.db
        .insertInto('restrictions')
        .values(values)
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
  }

  open(id: string) {
    return this.db
      .selectFrom('restrictions')
      .innerJoin('parcels', 'parcels.id', 'restrictions.parcel_id')
      .select(['restrictions.id', 'restrictions.kind', 'parcels.token_id'])
      .where('restrictions.id', '=', id)
      .where('restrictions.lifted_at', 'is', null)
      .executeTakeFirst();
  }

  async requestLift(id: string, documentId: string, userId: string): Promise<void> {
    await this.db
      .updateTable('restrictions')
      .set({ lift_requested_doc: documentId, lift_requested_by: userId })
      .where('id', '=', id)
      .execute();
  }
}
