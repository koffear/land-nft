import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class AmlRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  deal(id: string) {
    return this.db
      .selectFrom('deals')
      .innerJoin('parcels', 'parcels.id', 'deals.parcel_id')
      .select([
        'deals.id',
        'deals.price',
        'deals.created_at',
        'parcels.area_m2',
        'parcels.land_use_code',
      ])
      .where('deals.id', '=', id)
      .executeTakeFirstOrThrow();
  }

  sides(dealId: string) {
    return this.db
      .selectFrom('deal_parties')
      .select(['party_id', 'role'])
      .where('deal_id', '=', dealId)
      .where('role', 'in', ['SELLER', 'BUYER'])
      .execute();
  }

  async dealsSince(partyId: string, since: Date): Promise<number> {
    const row = await this.db
      .selectFrom('deal_parties')
      .innerJoin('deals', 'deals.id', 'deal_parties.deal_id')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('deal_parties.party_id', '=', partyId)
      .where('deal_parties.role', 'in', ['SELLER', 'BUYER'])
      .where('deals.created_at', '>=', since)
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  async insert(
    alerts: {
      deal_id: string;
      party_id: string | null;
      rule_code: string;
      severity: number;
      note: string;
    }[],
  ): Promise<void> {
    if (alerts.length > 0) await this.db.insertInto('aml_alerts').values(alerts).execute();
  }

  list(after: string | undefined, limit: number) {
    return this.db
      .selectFrom('aml_alerts')
      .select(['id', 'deal_id', 'rule_code', 'severity', 'status', 'note', 'created_at'])
      .$if(after !== undefined, (query) => query.where('created_at', '<', new Date(after ?? '')))
      .orderBy('created_at', 'desc')
      .limit(limit + 1)
      .execute();
  }
}
