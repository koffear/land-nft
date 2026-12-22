import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class DisputesRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async open(dealId: string, partyId: string, claimDoc: string): Promise<string> {
    const existing = await this.db
      .selectFrom('disputes')
      .select('id')
      .where('deal_id', '=', dealId)
      .where('claim_doc', '=', claimDoc)
      .executeTakeFirst();
    if (existing) return existing.id;
    return (
      await this.db
        .insertInto('disputes')
        .values({ deal_id: dealId, opened_by: partyId, claim_doc: claimDoc, opened_at: new Date() })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
  }

  byId(id: string) {
    return this.db
      .selectFrom('disputes')
      .select(['id', 'deal_id', 'closed_at'])
      .where('id', '=', id)
      .executeTakeFirst();
  }

  async setPendingRuling(id: string, rulingDoc: string, organizationId: string): Promise<void> {
    await this.db
      .updateTable('disputes')
      .set({ pending_ruling_doc: rulingDoc, ruling_org: organizationId })
      .where('id', '=', id)
      .execute();
  }
}
