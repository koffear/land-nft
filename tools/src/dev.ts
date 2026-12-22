import { buildWorld, startStack } from '@land/devstack';

// Ports match .env.example, so the web app and hand-written requests find the services there.
const API_PORT = 3000;
const GATEWAY_PORT = 4100;
const WEB_ORIGIN = 'http://127.0.0.1:5173';

// Setup signs in ten officers from 127.0.0.1 within seconds, over the per-address limit; the limiter has its own unit test.
const stack = await startStack({
  apiPort: API_PORT,
  gatewayPort: GATEWAY_PORT,
  webOrigin: WEB_ORIGIN,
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
  await buildWorld(stack);
} catch (error) {
  console.error(stack.logs('api'));
  await stack.stop();
  throw error;
}
console.log(`Bản mô phỏng học thuật. Không có giá trị pháp lý.
  API           ${stack.apiUrl}
  mock-gateway  ${stack.gatewayUrl}  (VNeID, ngân hàng, thuế, hệ thống thông tin đất đai)
  Hardhat       ${stack.rpcUrl}
Dữ liệu nằm trong bộ nhớ của lần chạy này: dừng bằng Ctrl+C, chạy lại là về trạng thái ban đầu.`);
