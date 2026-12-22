import { Inject, Injectable } from '@nestjs/common';
import type { Insertable } from 'kysely';
import type { DB } from '@land/db';
import type { Principal } from '../../core/request.js';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class DocumentsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async insert(values: Insertable<DB['documents']>): Promise<string> {
    return (
      await this.db.insertInto('documents').values(values).returning('id').executeTakeFirstOrThrow()
    ).id;
  }

  byId(id: string) {
    return this.db.selectFrom('documents').selectAll().where('id', '=', id).executeTakeFirst();
  }

  /** The uploader, any officer on duty, or a party of a deal the document belongs to. */
  // shortcut: any staff role reads any document (each personal-data read is audited); scope by case once officers are assigned per case.
  async canRead(id: string, principal: Principal): Promise<boolean> {
    if (principal.roles.size > 0) return true;
    const partyId = principal.partyId ?? '00000000-0000-0000-0000-000000000000';
    const row = await this.db
      .selectFrom('documents')
      .select('id')
      .where('id', '=', id)
      .where((eb) =>
        eb.or([
          eb('uploaded_by', '=', principal.userId),
          eb.exists(
            eb
              .selectFrom('deal_parties')
              .innerJoin('deals', 'deals.id', 'deal_parties.deal_id')
              .leftJoin('notarizations', 'notarizations.deal_id', 'deals.id')
              .leftJoin('tax_notices', 'tax_notices.deal_id', 'deals.id')
              .leftJoin('disputes', 'disputes.deal_id', 'deals.id')
              .leftJoin('registrations', 'registrations.deal_id', 'deals.id')
              .select('deals.id')
              .where('deal_parties.party_id', '=', partyId)
              .where((inner) =>
                inner.or([
                  inner('deals.terms_doc', '=', id),
                  inner('deals.release_doc', '=', id),
                  inner('notarizations.document_id', '=', id),
                  inner('tax_notices.document_id', '=', id),
                  inner('disputes.claim_doc', '=', id),
                  inner('disputes.ruling_doc', '=', id),
                  inner('registrations.reject_doc', '=', id),
                ]),
              ),
          ),
        ]),
      )
      .executeTakeFirst();
    return row !== undefined;
  }
}
