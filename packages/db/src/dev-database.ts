import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { arch, platform, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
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

/** pg_ctl from the binary package embedded-postgres itself loads for this machine. */
async function pgCtlPath(): Promise<string> {
  const os = platform() === 'win32' ? 'windows' : platform();
  const fromHere = createRequire(import.meta.url);
  const fromEmbedded = createRequire(fromHere.resolve('embedded-postgres'));
  const binaries: unknown = await import(
    pathToFileURL(fromEmbedded.resolve(`@embedded-postgres/${os}-${arch()}`)).href
  );
  if (
    typeof binaries !== 'object' ||
    binaries === null ||
    !('pg_ctl' in binaries) ||
    typeof binaries.pg_ctl !== 'string'
  )
    throw new Error('Gói PostgreSQL nhúng không có pg_ctl');
  return binaries.pg_ctl;
}

/** Lines of the server log shown when pg_ctl fails. */
const LOG_TAIL_LINES = 20;

function pgCtl(binary: string, databaseDir: string, args: string[]): Promise<void> {
  const logFile = join(databaseDir, 'server.log');
  return new Promise((resolve, reject) => {
    // No pipes: the server pg_ctl leaves running would inherit them and keep them open.
    const child = spawn(binary, [...args, '-D', databaseDir, '-l', logFile, '-w', '-s'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      const log = existsSync(logFile)
        ? readFileSync(logFile, 'utf8').split('\n').slice(-LOG_TAIL_LINES).join('\n')
        : '';
      reject(new Error(`pg_ctl ${args.join(' ')} thoát với mã ${String(code)}\n${log}`));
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
  const databaseDir = mkdtempSync(join(tmpdir(), 'land-pg-'));
  const server = new EmbeddedPostgres({
    databaseDir,
    port,
    user: USER,
    password: PASSWORD,
    persistent: false,
    onLog: () => undefined,
  });
  await server.initialise();
  // pg_ctl, not server.start(): postgres refuses an administrator account (the Windows CI
  // runner, an elevated terminal), and only pg_ctl drops those rights before starting it.
  const binary = await pgCtlPath();
  await pgCtl(binary, databaseDir, ['start', '-o', `-p ${port.toString()}`]);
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
    stop: async () => {
      await pgCtl(binary, databaseDir, ['stop', '-m', 'fast']);
      rmSync(databaseDir, { recursive: true, force: true });
    },
  };
}
