import type { DB } from '@land/db';
import { Inject, Injectable } from '@nestjs/common';
import type { Insertable } from 'kysely';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class TaxRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  notices(dealId: string) {
    return this.db
      .selectFrom('tax_notices')
      .innerJoin('documents', 'documents.id', 'tax_notices.document_id')
      .select(['tax_notices.obligation', 'tax_notices.amount', 'documents.content_hash'])
      .where('tax_notices.deal_id', '=', dealId)
      .execute();
  }

  dealPrice(dealId: string) {
    return this.db
      .selectFrom('deals')
      .select(['id', 'price', 'state'])
      .where('id', '=', dealId)
      .executeTakeFirst();
  }

  /** Both lines of one notice share one document and one noticeHash (prompt 8.4); a repeat adds nothing. */
  async insertNotices(rows: Insertable<DB['tax_notices']>[]): Promise<void> {
    await this.db
      .insertInto('tax_notices')
      .values(rows)
      .onConflict((conflict) => conflict.doNothing())
      .execute();
  }

  async hasNotices(dealId: string): Promise<boolean> {
    return (
      (await this.db
        .selectFrom('tax_notices')
        .select('id')
        .where('deal_id', '=', dealId)
        .executeTakeFirst()) !== undefined
    );
  }
}
