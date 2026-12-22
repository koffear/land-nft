import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class SharingRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  create(values: {
    partyId: string;
    parcelId: string;
    tokenHash: Buffer;
    fields: string[];
    maxViews: number;
    expiresAt: Date;
    noticeVersion: string;
  }) {
    return this.db.transaction().execute(async (trx) => {
      const consent = await trx
        .insertInto('data_consents')
        .values({
          party_id: values.partyId,
          purpose: 'SHARE_PARCEL_RECORD',
          recipient: 'Người giữ mã chia sẻ đã đăng nhập',
          notice_version: values.noticeVersion,
          expires_at: values.expiresAt,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return trx
        .insertInto('share_grants')
        .values({
          consent_id: consent.id,
          parcel_id: values.parcelId,
          token_hash: values.tokenHash,
          fields: values.fields,
          max_views: values.maxViews,
          expires_at: values.expiresAt,
        })
        .returning(['id', 'expires_at'])
        .executeTakeFirstOrThrow();
    });
  }

  async withdraw(grantId: string, partyId: string): Promise<boolean> {
    const result = await this.db
      .updateTable('data_consents')
      .set({ withdrawn_at: new Date() })
      .where('withdrawn_at', 'is', null)
      .where('party_id', '=', partyId)
      .where('id', 'in', (query) =>
        query.selectFrom('share_grants').select('consent_id').where('id', '=', grantId),
      )
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  /** One view is spent atomically, so two readers can never both take the last one. */
  spendView(tokenHash: Buffer) {
    return this.db
      .updateTable('share_grants')
      .set({ views: sql`views + 1` })
      .where('token_hash', '=', tokenHash)
      .where('views', '<', sql<number>`max_views`)
      .where('expires_at', '>', new Date())
      .where('consent_id', 'in', (query) =>
        query.selectFrom('data_consents').select('id').where('withdrawn_at', 'is', null),
      )
      .returning(['id', 'parcel_id', 'fields', 'expires_at', 'views', 'max_views'])
      .executeTakeFirst();
  }
}
