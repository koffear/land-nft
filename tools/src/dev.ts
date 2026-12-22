import { spawn } from 'node:child_process';
import { buildWorld, seedDemo, startStack } from '@land/devstack';

// Ports match .env.example, so the web app and hand-written requests find the services there.
const API_PORT = 3000;
const GATEWAY_PORT = 4100;
const WEB_ORIGIN = 'http://127.0.0.1:5173';
const RPC_PORT = 8545;

// Setup signs in ten officers from 127.0.0.1 within seconds, over the per-address limit; the limiter has its own unit test.
const stack = await startStack({
  apiPort: API_PORT,
  gatewayPort: GATEWAY_PORT,
  webOrigin: WEB_ORIGIN,
  rpcPort: RPC_PORT,
  apiRateLimits: false,
  featureListings: false,
});
const shutdown = async () => {
  await stack.stop();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());

try {
  await seedDemo(stack, await buildWorld(stack));
} catch (error) {
  console.error(stack.logs('api'));
  await stack.stop();
  throw error;
}
// Ctrl+C reaches Vite through the shared console, so it stops with the stack.
// One fixed command string: the shell is needed to find pnpm on Windows, and nothing here comes from input.
spawn('pnpm --filter @land/web dev', {
  stdio: 'inherit',
  shell: true,
  env: {
    ...process.env,
    VITE_API_URL: stack.apiUrl,
    VITE_CHAIN_ID: String(stack.deployment.chainId),
    VITE_RPC_URL: stack.rpcUrl,
    VITE_DEMO_MODE: 'true',
  },
});
console.log(`Bản mô phỏng học thuật. Không có giá trị pháp lý.
  Web           ${WEB_ORIGIN}  (chế độ demo: chọn tài khoản Hardhat ở nút “Ví”)
  API           ${stack.apiUrl}
  mock-gateway  ${stack.gatewayUrl}  (VNeID, ngân hàng, thuế, hệ thống thông tin đất đai)
  Hardhat       ${stack.rpcUrl}
Dữ liệu nằm trong bộ nhớ của lần chạy này: dừng bằng Ctrl+C, chạy lại là về trạng thái ban đầu.`);
