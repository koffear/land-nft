import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    // Files share one chain and one database: running them one after another keeps nonces and state simple.
    fileParallelism: false,
    hookTimeout: 180_000,
    testTimeout: 120_000,
  },
});
