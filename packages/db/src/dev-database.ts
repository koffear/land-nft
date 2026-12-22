import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

// Real PostgreSQL 16 binaries for tests, codegen and wiring checks; no Docker needed (DECISIONS T11).
const USER = 'land';
const PASSWORD = 'local-test-only';

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (address === null || typeof address === 'string') reject(new Error('No TCP port'));
        else resolve(address.port);
      });
    });
  });
}

export interface DevDatabase {
  /** Connection string for `database`, on the throwaway cluster. */
  urlFor: (database: string) => string;
  create: (database: string, template?: string) => Promise<void>;
  stop: () => Promise<void>;
}

export async function startDevDatabase(): Promise<DevDatabase> {
  const port = await freePort();
  const server = new EmbeddedPostgres({
    databaseDir: mkdtempSync(join(tmpdir(), 'land-pg-')),
    port,
    user: USER,
    password: PASSWORD,
    persistent: false,
    onLog: () => undefined,
  });
  await server.initialise();
  await server.start();
  const urlFor = (database: string) =>
    `postgres://${USER}:${PASSWORD}@127.0.0.1:${port}/${database}`;
  return {
    urlFor,
    create: async (database, template) => {
      const client = server.getPgClient();
      await client.connect();
      try {
        // initdb keeps the OS encoding (a UTF8 cluster fails on the non-ASCII install path on
        // Windows), so each database is created as UTF8 explicitly.
        const from =
          template === undefined
            ? `TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`
            : `TEMPLATE "${template}"`;
        await client.query(`CREATE DATABASE "${database}" ${from}`);
      } finally {
        await client.end();
      }
    },
    stop: () => server.stop(),
  };
}
