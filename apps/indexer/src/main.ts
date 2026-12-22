import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseDeployment } from '@land/chain';
import { createDatabase } from '@land/db';
import { http, createPublicClient } from 'viem';
import { readEnv } from './env.js';
import { reconcile } from './reconcile.js';
import { syncTo } from './sync.js';

const env = readEnv(process.env);
const file = fileURLToPath(import.meta.resolve(`@land/chain/deployments/${env.CHAIN_ID}.json`));
const deployment = parseDeployment(JSON.parse(readFileSync(file, 'utf8')), file);
const indexer = {
  db: createDatabase(env.DATABASE_URL, 'land_indexer'),
  // No block-number cache: the head must be fresh on every poll.
  client: createPublicClient({ transport: http(env.RPC_URL), cacheTime: 0 }),
  deployment,
};

function log(level: 'info' | 'error', message: string, fields: Record<string, unknown> = {}): void {
  console.log(
    JSON.stringify({
      time: new Date().toISOString(),
      level,
      service: 'indexer',
      message,
      ...fields,
    }),
  );
}

let lastReconcile = 0;
log('info', 'Bắt đầu đồng bộ', {
  chainId: deployment.chainId,
  startBlock: deployment.startBlock.toString(),
});
for (;;) {
  const latest = await indexer.client.getBlockNumber();
  const head = latest - BigInt(env.INDEXER_CONFIRMATIONS);
  try {
    const transactions = await syncTo(indexer, head);
    if (transactions > 0) log('info', 'Đã đồng bộ', { head: head.toString(), transactions });
    if (Date.now() - lastReconcile >= env.INDEXER_RECONCILE_INTERVAL_MS) {
      const mismatches = await reconcile(indexer, head);
      lastReconcile = Date.now();
      log(mismatches > 0 ? 'error' : 'info', 'Đối soát xong', { mismatches });
    }
  } catch (error) {
    log('error', 'Indexer dừng', { error: error instanceof Error ? error.message : String(error) });
    await indexer.db.destroy();
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, env.INDEXER_POLL_INTERVAL_MS));
}
