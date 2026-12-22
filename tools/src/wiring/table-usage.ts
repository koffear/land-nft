import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { listSourceFiles, toRepoPath } from '../repo-paths.js';

/** Code that reads or writes tables: API repositories and core services, indexer handlers, the seed. */
const USERS = ['apps/api/src/', 'apps/indexer/src/', 'packages/db/src/'];
const QUERY_CALLS =
  'selectFrom|insertInto|updateTable|deleteFrom|innerJoin|leftJoin|rightJoin|fullJoin';

export function checkTables(sql: string, code: string): string[] {
  const tables = [...sql.matchAll(/CREATE TABLE (\w+)/g)].map((match) => match[1] ?? '');
  return tables.flatMap((table) =>
    // A Kysely call naming the table ('deals' or 'deals as d'), or a column 'deals.id'.
    // A bare string is not enough: `kind: 'roles'` in access.ts is not the roles table.
    new RegExp(`(?:${QUERY_CALLS})\\(\\s*'${table}(?: as \\w+)?'|'${table}\\.\\w`).test(code)
      ? []
      : [`${table}: không repository, bộ xử lý indexer hay seed nào dùng bảng này`],
  );
}

/** W06: every table is used by at least one repository, indexer handler or the seed. */
export function checkTableUsage(root: string): string[] {
  const migrations = join(root, 'packages', 'db', 'migrations');
  const sql = readdirSync(migrations)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => readFileSync(join(migrations, name), 'utf8'))
    .join('\n');
  const code = listSourceFiles(root, ['.ts'])
    .filter((file) => {
      const path = toRepoPath(root, file);
      return USERS.some((dir) => path.startsWith(dir)) && !path.endsWith('.generated.ts');
    })
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
  return checkTables(sql, code);
}
