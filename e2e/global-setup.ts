import { fileURLToPath } from 'node:url';
import { buildWorld, seedDemo, startStack } from '@land/devstack';
import { createServer } from 'vite';
import { API_PORT, GATEWAY_PORT, RPC_PORT, WEB_PORT, WEB_URL } from './support/ports.js';
import type { E2EStack } from './support/stack.js';

const webRoot = fileURLToPath(new URL('../apps/web', import.meta.url));

/** The whole system once per run: chain, database, IPFS, apps, the demo seed and the web app in demo mode. */
export default async function globalSetup() {
  const stack = await startStack({
    apiPort: API_PORT,
    gatewayPort: GATEWAY_PORT,
    rpcPort: RPC_PORT,
    webOrigin: WEB_URL,
    // Every scenario signs people in from 127.0.0.1 within seconds; the limiter has its own API test.
    apiRateLimits: false,
    featureListings: false,
  });
  try {
    const world = await buildWorld(stack);
    const seed = await seedDemo(stack, world);
    Object.assign(process.env, {
      VITE_API_URL: stack.apiUrl,
      VITE_CHAIN_ID: String(stack.deployment.chainId),
      VITE_RPC_URL: stack.rpcUrl,
      VITE_DEMO_MODE: 'true',
    });
    const web = await createServer({
      root: webRoot,
      server: { port: WEB_PORT, strictPort: true },
      logLevel: 'warn',
    });
    await web.listen();
    const shared: E2EStack = {
      apiUrl: stack.apiUrl,
      rpcUrl: stack.rpcUrl,
      databaseUrl: stack.databaseUrl,
      world,
      escrow: stack.deployment.contracts.LandEscrow,
      parcels: seed.parcels,
    };
    // Playwright hands the global setup's environment to every worker.
    process.env.E2E_STACK = JSON.stringify(shared);
    return async () => {
      await web.close();
      await stack.stop();
    };
  } catch (error) {
    console.error(stack.logs('api'));
    await stack.stop();
    throw error;
  }
}
