import { signGatewayRequest } from '@land/chain';
import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { ApiEnv } from '../core/env.js';
import { ENV } from '../core/tokens.js';

/** A mock system that does not answer within this time counts as unavailable. */
const GATEWAY_TIMEOUT_MS = 10_000;

/** Signed HTTP to mock-gateway; replies are validated, never trusted as is. */
@Injectable()
export class GatewayClient {
  constructor(@Inject(ENV) private readonly env: ApiEnv) {}

  get baseUrl(): string {
    return this.env.GATEWAY_URL;
  }

  async call<T>(
    method: 'GET' | 'POST',
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
  ): Promise<T> {
    const text = body === undefined ? '' : JSON.stringify(body);
    let response: Response;
    try {
      response = await fetch(new URL(path, this.env.GATEWAY_URL), {
        method,
        headers: {
          'content-type': 'application/json',
          ...signGatewayRequest(this.env.GATEWAY_HMAC_SECRET, { method, path, body: text }),
        },
        ...(body === undefined ? {} : { body: text }),
        signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
      });
    } catch (error) {
      throw new DomainError(
        'GATEWAY_UNAVAILABLE',
        'Hệ thống bên ngoài không trả lời, vui lòng thử lại',
        {
          path,
          reason: error instanceof Error ? error.name : 'unknown',
        },
      );
    }
    const json: unknown = await response.json();
    if (!response.ok) {
      const code =
        typeof json === 'object' && json !== null && 'code' in json
          ? String(json.code)
          : String(response.status);
      if (response.status === 409)
        throw new DomainError('CONFLICT', 'Hệ thống bên ngoài báo trùng nội dung khác', {
          path,
          code,
        });
      if (response.status === 404)
        throw new DomainError('NOT_FOUND', 'Hệ thống bên ngoài không có dữ liệu này', {
          path,
          code,
        });
      throw new DomainError('GATEWAY_UNAVAILABLE', 'Hệ thống bên ngoài từ chối yêu cầu', {
        path,
        code,
      });
    }
    return schema.parse(json);
  }
}
