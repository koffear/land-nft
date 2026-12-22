import { randomUUID } from 'node:crypto';
import { DomainError } from '@land/domain';
import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Response } from 'express';
import { AppModule, FEATURE_MODULES } from './app.module.js';
import type { ApiEnv } from './core/env.js';
import type { ApiRequest } from './core/request.js';
import { assertAccessDeclared, controllersOf, listRoutes } from './core/route-table.js';

/** A 50 MiB document grows by a third in base64; the size itself is checked on the decoded bytes. */
const JSON_BODY_LIMIT = '70mb';

function requestId(request: ApiRequest, response: Response, next: NextFunction): void {
  request.requestId = randomUUID();
  response.setHeader('x-request-id', request.requestId);
  next();
}

/** Zod messages describe the rule broken, never the value sent, so nothing personal is echoed (rule 6). */
const validation = new StandardSchemaValidationPipe({
  exceptionFactory: (issues) => {
    const [first] = issues;
    const field =
      first?.path
        ?.map((segment) => (typeof segment === 'object' ? String(segment.key) : String(segment)))
        .join('.') ?? '';
    return new DomainError('INVALID_INPUT', first?.message ?? 'Dữ liệu không hợp lệ', { field });
  },
});

export async function createApp(env: ApiEnv): Promise<INestApplication> {
  // Refuses to start when any route lacks @Public, @Authenticated, @Roles or @Hmac (prompt 9.2).
  assertAccessDeclared(listRoutes(controllersOf(FEATURE_MODULES)));
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
    rawBody: true,
    logger: ['error', 'warn'],
  });
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.use(requestId);
  app.use(cookieParser());
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true });
  app.useGlobalPipes(validation);
  app.enableShutdownHooks();
  await app.init();
  return app;
}
