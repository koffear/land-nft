import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePort } from '@land/db/dev';
import { path as kuboPath } from 'kubo';

const API_READY_TIMEOUT_MS = 60_000;
const API_POLL_MS = 250;

export interface LocalIpfs {
  apiUrl: string;
  stop: () => void;
}

function runIpfs(repo: string, args: string[]): void {
  const result = spawnSync(kuboPath(), args, {
    env: { ...process.env, IPFS_PATH: repo },
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new Error(`ipfs ${args.join(' ')} lỗi: ${result.stderr}`);
}

async function apiAnswers(apiUrl: string): Promise<boolean> {
  try {
    return (await fetch(`${apiUrl}/api/v0/id`, { method: 'POST' })).ok;
  } catch {
    // Refused until the daemon listens; the caller retries until its deadline.
    return false;
  }
}

/**
 * A throwaway Kubo repo, offline: no peers, no public gateway. Documents only ever reach it
 * encrypted (prompt 9.4); the shared private network with a swarm key is the Docker setup.
 */
export async function startIpfs(): Promise<LocalIpfs> {
  const repo = mkdtempSync(join(tmpdir(), 'land-ipfs-'));
  const port = await freePort();
  runIpfs(repo, ['init', '--profile', 'test', '--empty-repo']);
  runIpfs(repo, ['config', 'Addresses.API', `/ip4/127.0.0.1/tcp/${port}`]);
  runIpfs(repo, ['config', '--json', 'Addresses.Gateway', '[]']);
  const daemon = spawn(kuboPath(), ['daemon', '--offline'], {
    env: { ...process.env, IPFS_PATH: repo },
    stdio: 'ignore',
  });
  const apiUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + API_READY_TIMEOUT_MS;
  while (!(await apiAnswers(apiUrl))) {
    if (daemon.exitCode !== null) throw new Error(`ipfs daemon thoát với mã ${daemon.exitCode}`);
    if (Date.now() > deadline) {
      daemon.kill();
      throw new Error(`ipfs daemon không trả lời ở ${apiUrl}`);
    }
    await new Promise((resolve) => setTimeout(resolve, API_POLL_MS));
  }
  return { apiUrl, stop: () => daemon.kill() };
}
