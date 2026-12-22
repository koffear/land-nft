import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
    unstubGlobals: true,
    env: {
      VITE_API_URL: 'http://127.0.0.1:3000',
      VITE_CHAIN_ID: '31337',
      VITE_RPC_URL: 'http://127.0.0.1:8545',
      VITE_DEMO_MODE: 'false',
    },
  },
});
