import { randomBytes } from 'node:crypto';
import { type Deployment, LOCAL_ACCOUNT_INDEX, LOCAL_CHAIN_ID } from '@land/chain';
import { createDatabase, migrateToLatest, seedReferenceData } from '@land/db';
import { freePort, startDevDatabase } from '@land/db/dev';
import { bytesToHex } from 'viem';
import { mnemonicToAccount } from 'viem/accounts';
import { type AppName, type RunningApp, startApp } from './apps.js';
import { deployContracts, startChain } from './chain.js';
import { startIpfs } from './ipfs.js';

/** Hardhat's well-known development mnemonic: its keys are public and fund nothing real. */
const HARDHAT_MNEMONIC = 'test test test test test test test test test test test junk';
const DATABASE = 'land';
const SECRET_BYTES = 32;
const INDEXER_POLL_MS = 200;
const RECONCILE_INTERVAL_MS = 600_000;

export interface StackOptions {
  apiPort?: number;
  gatewayPort?: number;
  rpcPort?: number;
  webOrigin: string;
  apiRateLimits: boolean;
  featureListings: boolean;
  onLog?: (app: AppName, line: string) => void;
}

export interface Stack {
  apiUrl: string;
  gatewayUrl: string;
  databaseUrl: string;
  rpcUrl: string;
  deployment: Deployment;
  /** Shared with the apps for HMAC; tests sign gateway calls with it. */
  hmacSecret: string;
  logs: (app: AppName) => string;
  stop: () => Promise<void>;
}

/** The private key of a Hardhat account, derived from the public development mnemonic. */
export function hardhatKey(index: number): `0x${string}` {
  const key = mnemonicToAccount(HARDHAT_MNEMONIC, { addressIndex: index }).getHdKey().privateKey;
  if (!key) throw new Error(`Không suy ra được khóa tài khoản Hardhat ${index}`);
  return bytesToHex(key);
}

/** PostgreSQL, Hardhat, Kubo, then mock-gateway, indexer and api as child processes: no Docker (DECISIONS T19). */
export async function startStack(options: StackOptions): Promise<Stack> {
  const [cluster, chain, ipfs] = await Promise.all([
    startDevDatabase(),
    startChain(options.rpcPort),
    startIpfs(),
  ]);
  const running: RunningApp[] = [];
  const stopAll = async () => {
    for (const app of running.reverse()) await app.stop();
    chain.stop();
    ipfs.stop();
    await cluster.stop();
  };
  try {
    await cluster.create(DATABASE);
    const databaseUrl = cluster.urlFor(DATABASE);
    await migrateToLatest(databaseUrl);
    const db = createDatabase(databaseUrl);
    await seedReferenceData(db);
    await db.destroy();
    const deployment = await deployContracts(chain.rpcUrl);
    const apiPort = options.apiPort ?? (await freePort());
    const gatewayPort = options.gatewayPort ?? (await freePort());
    const apiUrl = `http://127.0.0.1:${apiPort}`;
    const gatewayUrl = `http://127.0.0.1:${gatewayPort}`;
    const hmacSecret = randomBytes(SECRET_BYTES).toString('hex');
    const shared = {
      DATABASE_URL: databaseUrl,
      RPC_URL: chain.rpcUrl,
      CHAIN_ID: String(LOCAL_CHAIN_ID),
      GATEWAY_HMAC_SECRET: hmacSecret,
    };
    const appLogs = new Map<AppName, RunningApp>();
    const start = async (
      name: AppName,
      env: Record<string, string>,
      ready: Parameters<typeof startApp>[2],
    ) => {
      const app = await startApp(
        name,
        { ...shared, ...env },
        ready,
        options.onLog && ((line) => options.onLog?.(name, line)),
      );
      running.push(app);
      appLogs.set(name, app);
    };
    await start(
      'mock-gateway',
      {
        GATEWAY_PORT: String(gatewayPort),
        GATEWAY_CALLBACK_URL: apiUrl,
        GATEWAY_VNEID_REDIRECT_URL: `${apiUrl}/auth/vneid/callback`,
        GATEWAY_BANK_PRIVATE_KEY: hardhatKey(LOCAL_ACCOUNT_INDEX.escrowBank),
        GATEWAY_FAULTS_ENABLED: 'true',
      },
      { url: gatewayUrl },
    );
    await start(
      'indexer',
      {
        INDEXER_CONFIRMATIONS: '0',
        INDEXER_POLL_INTERVAL_MS: String(INDEXER_POLL_MS),
        INDEXER_RECONCILE_INTERVAL_MS: String(RECONCILE_INTERVAL_MS),
      },
      { logIncludes: 'Bắt đầu đồng bộ' },
    );
    await start(
      'api',
      {
        API_PORT: String(apiPort),
        API_PUBLIC_URL: apiUrl,
        WEB_ORIGIN: options.webOrigin,
        IPFS_API_URL: ipfs.apiUrl,
        GATEWAY_URL: gatewayUrl,
        API_MASTER_KEY: randomBytes(SECRET_BYTES).toString('hex'),
        FEATURE_LISTINGS: String(options.featureListings),
        API_RATE_LIMITS: String(options.apiRateLimits),
      },
      { url: `${apiUrl}/public/parcels` },
    );
    return {
      apiUrl,
      gatewayUrl,
      databaseUrl,
      rpcUrl: chain.rpcUrl,
      deployment,
      hmacSecret,
      logs: (name) => appLogs.get(name)?.logs() ?? '',
      stop: stopAll,
    };
  } catch (error) {
    await stopAll();
    throw error;
  }
}
