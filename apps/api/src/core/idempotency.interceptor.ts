import { createHash } from 'node:crypto';
import { DomainError } from '@land/domain';
import type { Json } from '@land/db';
import {
  type CallHandler,
  type ExecutionContext,
  Inject,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { type Observable, from, lastValueFrom } from 'rxjs';
import type { ApiRequest } from './request.js';
import { DATABASE, type Database } from './tokens.js';

const HEADER = 'idempotency-key';
/** Stored replies are kept a day; a retry later than that is a new command. */
const KEEP_MS = 24 * 60 * 60 * 1000;

/** A repeated write with the same Idempotency-Key returns the first reply instead of running again. */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<ApiRequest>();
    const key = request.header(HEADER);
    if (!key || request.method === 'GET' || !request.principal) return next.handle();
    return from(this.run(request.principal.userId, key, request, next));
  }

  private async run(
    actorId: string,
    key: string,
    request: ApiRequest,
    next: CallHandler,
  ): Promise<unknown> {
    const requestHash = createHash('sha256')
      .update(
        `${request.method} ${request.originalUrl}\n${request.rawBody?.toString('utf8') ?? ''}`,
      )
      .digest();
    const stored = await this.db
      .selectFrom('idempotency_keys')
      .select(['request_hash', 'response'])
      .where('actor_id', '=', actorId)
      .where('key', '=', key)
      .where('expires_at', '>', new Date())
      .executeTakeFirst();
    if (stored) {
      if (!stored.request_hash.equals(requestHash))
        throw new DomainError('IDEMPOTENCY_CONFLICT', 'Idempotency-Key đã dùng cho yêu cầu khác');
      return stored.response;
    }
    const response: unknown = await lastValueFrom(next.handle(), { defaultValue: null });
    await this.db
      .insertInto('idempotency_keys')
      .values({
        actor_id: actorId,
        key,
        request_hash: requestHash, // Handlers return plain JSON objects, the same value Express is about to serialize.
        response: response as Json,
        expires_at: new Date(Date.now() + KEEP_MS),
      })
      .onConflict((conflict) => conflict.columns(['actor_id', 'key']).doNothing())
      .execute();
    return response;
  }
}
