// Fixed so the web app can be built with its API address; they differ from pnpm dev's, so both can run at once.
export const API_PORT = 3100;
export const GATEWAY_PORT = 4200;
export const RPC_PORT = 8645;
export const WEB_PORT = 5174;
export const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
