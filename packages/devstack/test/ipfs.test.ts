import { describe, expect, it } from 'vitest';
import { startIpfs } from '../src/ipfs.js';

describe('devstack ipfs', () => {
  it('stores and returns bytes through the Kubo HTTP API, with no public gateway', async () => {
    const ipfs = await startIpfs();
    try {
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array([1, 2, 3])]));
      const added = (await (
        await fetch(`${ipfs.apiUrl}/api/v0/add?pin=true`, { method: 'POST', body: form })
      ).json()) as { Hash: string };
      const read = await fetch(`${ipfs.apiUrl}/api/v0/cat?arg=${added.Hash}`, { method: 'POST' });
      expect(new Uint8Array(await read.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
      const gateway = await fetch(`${ipfs.apiUrl}/api/v0/config?arg=Addresses.Gateway`, {
        method: 'POST',
      });
      expect(((await gateway.json()) as { Value: unknown }).Value).toEqual([]);
    } finally {
      ipfs.stop();
    }
  }, 120_000);
});
