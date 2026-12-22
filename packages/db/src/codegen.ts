import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startDevDatabase } from './dev-database.js';
import { migrateToLatest } from './migrate.js';

const outFile = fileURLToPath(new URL('./database.generated.ts', import.meta.url));
const codegenBin = join(
  dirname(createRequire(import.meta.url).resolve('kysely-codegen/package.json')),
  'dist/cli/bin.js',
);

/**
 * Migrates a throwaway database and runs kysely-codegen against it. With `verify`, fails when
 * src/database.generated.ts no longer matches the migrated schema (W05).
 */
export async function generateDatabaseTypes(mode: 'write' | 'verify'): Promise<{
  ok: boolean;
  output: string;
}> {
  const cluster = await startDevDatabase();
  try {
    await cluster.create('codegen');
    await migrateToLatest(cluster.urlFor('codegen'));
    const result = spawnSync(
      process.execPath,
      [
        codegenBin,
        '--dialect=postgres',
        `--url=${cluster.urlFor('codegen')}`,
        `--out-file=${outFile}`,
        '--date-parser=string',
        '--exclude-pattern=pgmigrations',
        ...(mode === 'verify' ? ['--verify'] : []),
      ],
      { encoding: 'utf8' },
    );
    return { ok: result.status === 0, output: `${result.stdout}${result.stderr}`.trim() };
  } finally {
    await cluster.stop();
  }
}
