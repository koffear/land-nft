import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class LegalRulesRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  byCode(code: string) {
    return this.db
      .selectFrom('legal_rules')
      .select([
        'id',
        'code',
        'citation',
        'params',
        sql<string>`lower(effective)::text`.as('effectiveFrom'),
        sql<string | null>`upper(effective)::text`.as('effectiveTo'),
      ])
      .where('code', '=', code)
      .execute();
  }
}
