import hardhatToolboxViemPlugin from '@nomicfoundation/hardhat-toolbox-viem';
import { configVariable, defineConfig } from 'hardhat/config';

export default defineConfig({
  plugins: [hardhatToolboxViemPlugin],
  paths: {
    sources: './src',
    tests: { solidity: './test', nodejs: './test' },
  },
  solidity: {
    version: '0.8.39',
    settings: {
      optimizer: { enabled: true, runs: 200 },
    },
  },
  networks: {
    // Local node started by tools/devstack (pnpm dev, indexer and E2E tests); tests pass a free port.
    devstack: {
      type: 'http',
      chainType: 'l1',
      url: configVariable('DEVSTACK_RPC_URL', { default: 'http://127.0.0.1:8545' }),
    },
    sepolia: {
      type: 'http',
      chainType: 'l1',
      url: configVariable('SEPOLIA_RPC_URL'),
      accounts: [configVariable('SEPOLIA_DEPLOYER_KEY')],
    },
  },
});
