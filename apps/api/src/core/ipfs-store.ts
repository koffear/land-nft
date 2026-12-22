import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { ApiEnv } from './env.js';
import { ENV } from './tokens.js';

const IPFS_TIMEOUT_MS = 30_000;

/** Private Kubo node over its HTTP API. Only ciphertext is ever stored here (prompt 9.4). */
@Injectable()
export class IpfsStore {
  constructor(@Inject(ENV) private readonly env: ApiEnv) {}

  async add(ciphertext: Buffer): Promise<string> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(ciphertext)]));
    const response = await this.request('/api/v0/add?pin=true&cid-version=1', form);
    return `ipfs://${z.object({ Hash: z.string() }).parse(await response.json()).Hash}`;
  }

  async get(storageUri: string): Promise<Buffer> {
    const cid = storageUri.replace(/^ipfs:\/\//, '');
    const response = await this.request(`/api/v0/cat?arg=${encodeURIComponent(cid)}`);
    return Buffer.from(await response.arrayBuffer());
  }

  private async request(path: string, body?: FormData): Promise<Response> {
    const response = await fetch(new URL(path, this.env.IPFS_API_URL), {
      method: 'POST',
      ...(body && { body }),
      signal: AbortSignal.timeout(IPFS_TIMEOUT_MS),
    }).catch((error: unknown) => {
      throw new DomainError('GATEWAY_UNAVAILABLE', 'Kho tài liệu không trả lời', {
        reason: error instanceof Error ? error.name : 'unknown',
      });
    });
    if (!response.ok)
      throw new DomainError('GATEWAY_UNAVAILABLE', 'Kho tài liệu từ chối yêu cầu', {
        status: String(response.status),
      });
    return response;
  }
}
