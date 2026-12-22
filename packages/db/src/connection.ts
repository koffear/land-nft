import { CompiledQuery, Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './database.generated.js';

/** `date` columns stay `YYYY-MM-DD` strings: pg would turn them into local-midnight Date objects. */
const types = new pg.TypeOverrides();
types.setTypeParser(pg.types.builtins.DATE, (value) => value);

/** Database role of each app (migration 0007); the API cannot write what only the indexer may. */
export type AppRole = 'land_api' | 'land_indexer';

export function createDatabase(connectionString: string, role?: AppRole): Kysely<DB> {
  const pool = new pg.Pool({ connectionString, types });
  return new Kysely<DB>({
    dialect: new PostgresDialect({
      pool,
      ...(role && {
        onCreateConnection: async (connection) => {
          await connection.executeQuery(CompiledQuery.raw(`SET ROLE ${role}`));
        },
      }),
    }),
  });
}
