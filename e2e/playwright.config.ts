import { defineConfig, devices } from '@playwright/test';
import { WEB_URL } from './support/ports.js';

export default defineConfig({
  testDir: 'tests',
  // One chain and one database for the run; scenarios touch different parcels but share the clock.
  workers: 1,
  fullyParallel: false,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [['list']],
  globalSetup: './global-setup.ts',
  use: {
    baseURL: WEB_URL,
    ...devices['Desktop Chrome'],
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    trace: 'retain-on-failure',
  },
});
