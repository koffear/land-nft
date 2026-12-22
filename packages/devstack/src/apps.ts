import { type ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appsDir = fileURLToPath(new URL('../../../apps', import.meta.url));
const READY_TIMEOUT_MS = 60_000;
const POLL_MS = 200;
const KEPT_LOG_LINES = 200;

export type AppName = 'api' | 'indexer' | 'mock-gateway';

export interface RunningApp {
  stop: () => Promise<void>;
  /** Last lines the app printed, for a failing test to show. */
  logs: () => string;
}

/** Ready when the URL answers any HTTP response, or when the app prints the given line. */
export type Readiness = { url: string } | { logIncludes: string };

async function answers(url: string): Promise<boolean> {
  try {
    await fetch(url);
    return true;
  } catch {
    // Refused until the app listens; the caller retries until its deadline.
    return false;
  }
}

function exited(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null) resolve();
    else
      child.once('exit', () => {
        resolve();
      });
  });
}

/** Runs apps/<name>/src/main.ts with tsx, exactly as `pnpm --filter <app> start` does. */
export async function startApp(
  name: AppName,
  env: Record<string, string>,
  ready: Readiness,
  onLog?: (line: string) => void,
): Promise<RunningApp> {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
    cwd: join(appsDir, name),
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const lines: string[] = [];
  let printed = '';
  const collect = (chunk: Buffer) => {
    const text = chunk.toString();
    printed += text;
    for (const line of text.split(/\r?\n/).filter(Boolean)) {
      lines.push(line);
      if (lines.length > KEPT_LOG_LINES) lines.shift();
      onLog?.(line);
    }
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  const logs = () => lines.join('\n');
  const deadline = Date.now() + READY_TIMEOUT_MS;
  for (;;) {
    if (child.exitCode !== null)
      throw new Error(`${name} thoát với mã ${child.exitCode}:\n${logs()}`);
    if ('url' in ready ? await answers(ready.url) : printed.includes(ready.logIncludes)) break;
    if (Date.now() > deadline) {
      child.kill();
      throw new Error(`${name} chưa sẵn sàng sau ${READY_TIMEOUT_MS} ms:\n${logs()}`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return {
    logs,
    stop: async () => {
      child.kill();
      await exited(child);
    },
  };
}
