import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class ListingsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Public listing rows carry no seller and no price (rule 6). */
  open(after: string | undefined, limit: number) {
    return this.db
      .selectFrom('listings')
      .innerJoin('parcels', 'parcels.id', 'listings.parcel_id')
      .select([
        'listings.id',
        'listings.description',
        'listings.planning_disclosed',
        'listings.created_at',
        'listings.expires_at',
        'parcels.land_code',
        'parcels.area_m2',
        'parcels.land_use_code',
      ])
      .where('listings.status', '=', 'OPEN')
      .where('listings.expires_at', '>', new Date())
      .$if(after !== undefined, (query) => query.where('listings.id', '<', after ?? ''))
      .orderBy('listings.id', 'desc')
      .limit(limit + 1)
      .execute();
  }

  isRepresentative(parcelId: string, partyId: string) {
    return this.db
      .selectFrom('holdings')
      .select('id')
      .where('parcel_id', '=', parcelId)
      .where('party_id', '=', partyId)
      .where('is_representative', '=', true)
      .where('valid_to', 'is', null)
      .executeTakeFirst();
  }

  create(values: {
    parcelId: string;
    partyId: string;
    askPrice: string;
    description: string | null;
    planningDisclosed: boolean;
    expiresAt: Date;
  }) {
    return this.db
      .insertInto('listings')
      .values({
        parcel_id: values.parcelId,
        seller_party_id: values.partyId,
        ask_price: values.askPrice,
        description: values.description,
        planning_disclosed: values.planningDisclosed,
        expires_at: values.expiresAt,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
  }

  async setStatus(
    id: string,
    partyId: string,
    status: 'OPEN' | 'PAUSED' | 'CLOSED',
  ): Promise<boolean> {
    const result = await this.db
      .updateTable('listings')
      .set({ status })
      .where('id', '=', id)
      .where('seller_party_id', '=', partyId)
      .where('status', 'in', ['OPEN', 'PAUSED'])
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }
}
