import { type ChildProcess, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Deployment, LOCAL_CHAIN_ID, parseDeployment } from '@land/chain';
import { freePort } from '@land/db/dev';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const contractsDir = join(repoRoot, 'contracts');
const hardhatCli = join(contractsDir, 'node_modules', 'hardhat', 'dist', 'src', 'cli.js');
const RPC_READY_TIMEOUT_MS = 60_000;
const RPC_POLL_MS = 250;

export interface LocalChain {
  rpcUrl: string;
  stop: () => void;
}

async function rpcAnswers(rpcUrl: string): Promise<boolean> {
  try {
    const response = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
    });
    return response.ok;
  } catch {
    // Connection refused until the node listens; the caller retries until its deadline.
    return false;
  }
}

function waitForExit(child: ChildProcess, label: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let output = '';
    const collect = (chunk: Buffer) => {
      output += chunk.toString();
    };
    child.stdout?.on('data', collect);
    child.stderr?.on('data', collect);
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${label} thoát với mã ${String(code)}:\n${output}`));
    });
  });
}

/** A fresh Hardhat node, on a free port unless one is given: deterministic addresses, so tests never share state. */
export async function startChain(fixedPort?: number): Promise<LocalChain> {
  const port = fixedPort ?? (await freePort());
  const rpcUrl = `http://127.0.0.1:${port}`;
  const node = spawn(
    process.execPath,
    [hardhatCli, 'node', '--hostname', '127.0.0.1', '--port', String(port)],
    {
      cwd: contractsDir,
      stdio: 'ignore',
    },
  );
  const deadline = Date.now() + RPC_READY_TIMEOUT_MS;
  while (!(await rpcAnswers(rpcUrl))) {
    if (node.exitCode !== null) throw new Error(`hardhat node thoát với mã ${node.exitCode}`);
    if (Date.now() > deadline) {
      node.kill();
      throw new Error(`hardhat node không trả lời ở ${rpcUrl}`);
    }
    await new Promise((resolve) => setTimeout(resolve, RPC_POLL_MS));
  }
  return { rpcUrl, stop: () => node.kill() };
}

/** Runs the same deploy and grant-roles scripts as `pnpm --filter @land/contracts deploy:local`. */
export async function deployContracts(rpcUrl: string): Promise<Deployment> {
  for (const script of ['scripts/deploy.ts', 'scripts/grant-roles.ts']) {
    const child = spawn(process.execPath, [hardhatCli, 'run', '--network', 'devstack', script], {
      cwd: contractsDir,
      env: { ...process.env, DEVSTACK_RPC_URL: rpcUrl },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForExit(child, script);
  }
  const file = join(repoRoot, 'packages', 'chain', 'src', 'deployments', `${LOCAL_CHAIN_ID}.json`);
  return parseDeployment(JSON.parse(readFileSync(file, 'utf8')), file);
}
