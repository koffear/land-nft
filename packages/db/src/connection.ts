import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './database.generated.js';

/** `date` columns stay `YYYY-MM-DD` strings: pg would turn them into local-midnight Date objects. */
const types = new pg.TypeOverrides();
types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export function createDatabase(connectionString: string): Kysely<DB> {
  const pool = new pg.Pool({ connectionString, types });
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}
