import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseDeployment } from '@land/chain';
import { createBankChain } from './bank.js';
import { readEnv } from './env.js';
import { startGateway } from './gateway.js';

const env = readEnv(process.env);
const file = fileURLToPath(import.meta.resolve(`@land/chain/deployments/${env.CHAIN_ID}.json`));
const deployment = parseDeployment(JSON.parse(readFileSync(file, 'utf8')), file);
const log = (entry: Record<string, unknown>) => {
  console.log(
    JSON.stringify({ time: new Date().toISOString(), service: 'mock-gateway', ...entry }),
  );
};
const gateway = await startGateway({
  port: env.GATEWAY_PORT,
  hmacSecret: env.GATEWAY_HMAC_SECRET,
  callbackUrl: env.GATEWAY_CALLBACK_URL,
  vneidRedirectUrl: env.GATEWAY_VNEID_REDIRECT_URL,
  faultsEnabled: env.GATEWAY_FAULTS_ENABLED,
  bank: createBankChain(
    env.RPC_URL,
    env.GATEWAY_BANK_PRIVATE_KEY,
    deployment.contracts.VNDSettlementToken,
  ),
  log,
});
log({
  level: 'info',
  message: 'mock-gateway đang chạy',
  url: gateway.url,
  faults: env.GATEWAY_FAULTS_ENABLED,
});
