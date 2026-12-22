import type { AddressInfo } from 'node:net';
import { type BankChain, bankRoutes } from './bank.js';
import { createCallback } from './callback.js';
import { devRoutes } from './dev-routes.js';
import { FaultPlan } from './faults.js';
import { createGatewayServer } from './http.js';
import { lisRoutes } from './lis.js';
import { taxRoutes } from './tax.js';
import { vneidRoutes } from './vneid.js';

export interface GatewayConfig {
  port: number;
  hmacSecret: string;
  callbackUrl: string;
  vneidRedirectUrl: string;
  faultsEnabled: boolean;
  bank: BankChain;
  log: (entry: Record<string, unknown>) => void;
}

/** One process, four separate systems: VNeID, bank, LIS and tax (prompt section 10). */
export async function startGateway(
  config: GatewayConfig,
): Promise<{ url: string; close: () => Promise<void> }> {
  const now = () => new Date();
  const callback = createCallback(config.callbackUrl, config.hmacSecret, config.log);
  const faults = config.faultsEnabled ? new FaultPlan() : undefined;
  const routes = [
    ...vneidRoutes({ redirectUrl: config.vneidRedirectUrl, hmacSecret: config.hmacSecret, now }),
    ...bankRoutes(config.bank, callback, config.log),
    ...lisRoutes(now),
    ...taxRoutes(callback, now, config.log),
    ...(faults ? devRoutes(faults) : []),
  ];
  const server = createGatewayServer({
    routes,
    hmacSecret: config.hmacSecret,
    faults,
    log: config.log,
  });
  await new Promise<void>((resolve) => server.listen(config.port, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      }),
  };
}
