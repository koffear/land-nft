import { describe, expect, it } from 'vitest';
import { deployContracts, startChain } from '../src/chain.js';

describe('devstack chain', () => {
  it('starts a node and deploys the four contracts to it', async () => {
    const chain = await startChain();
    try {
      const deployment = await deployContracts(chain.rpcUrl);
      expect(deployment.chainId).toBe(31337);
      expect(Object.keys(deployment.contracts)).toHaveLength(4);
    } finally {
      chain.stop();
    }
  }, 120_000);
});
