import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyGatewayRequest } from '@land/chain';
import type { z } from 'zod';
import { type FaultGroup, type FaultPlan, sleep } from './faults.js';

/** Largest body any mock route accepts; real payloads are a few hundred bytes. */
const MAX_BODY_BYTES = 65_536;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface GatewayRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  params: Record<string, string>;
  body: string;
  /** Set by the `duplicate` fault: the handler sends its callback twice. */
  duplicate: boolean;
}

export type Reply =
  | { status: number; json: unknown }
  | { status: number; html: string }
  | { status: 303; redirect: string };

export interface Route {
  method: 'GET' | 'POST';
  pattern: string;
  group: FaultGroup;
  /** `hmac`: only the API may call it; `browser`: the citizen's browser during the VNeID login. */
  access: 'hmac' | 'browser' | 'dev';
  handle: (request: GatewayRequest) => Reply | Promise<Reply>;
}

export function parseJson<T>(schema: z.ZodType<T>, request: GatewayRequest): T {
  let value: unknown;
  try {
    value = JSON.parse(request.body);
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Thân yêu cầu không phải JSON');
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new HttpError(400, 'INVALID_INPUT', parsed.error.message);
  return parsed.data;
}

function match(pattern: string, path: string): Record<string, string> | undefined {
  const expected = pattern.split('/');
  const actual = path.split('/');
  if (expected.length !== actual.length) return undefined;
  const params: Record<string, string> = {};
  for (const [index, part] of expected.entries()) {
    const value = actual[index] ?? '';
    if (part.startsWith(':')) params[part.slice(1)] = decodeURIComponent(value);
    else if (part !== value) return undefined;
  }
  return params;
}

async function readBody(request: IncomingMessage): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'BODY_TOO_LARGE', 'Thân yêu cầu quá lớn');
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function send(response: ServerResponse, reply: Reply): void {
  if ('redirect' in reply) {
    response.writeHead(303, { location: reply.redirect }).end();
  } else if ('html' in reply) {
    response
      .writeHead(reply.status, { 'content-type': 'text/html; charset=utf-8' })
      .end(reply.html);
  } else {
    response
      .writeHead(reply.status, { 'content-type': 'application/json' })
      .end(JSON.stringify(reply.json));
  }
}

/** RFC 9457 problem details with a stable `code`. */
function problem(error: HttpError): Reply {
  return {
    status: error.status,
    json: {
      type: `urn:land:mock-gateway:${error.code}`,
      title: error.message,
      status: error.status,
      code: error.code,
    },
  };
}

export interface ServerOptions {
  routes: readonly Route[];
  hmacSecret: string;
  faults: FaultPlan | undefined;
  log: (entry: Record<string, unknown>) => void;
}

async function dispatch(
  options: ServerOptions,
  incoming: IncomingMessage,
  response: ServerResponse,
) {
  const url = new URL(incoming.url ?? '/', 'http://gateway');
  const method = incoming.method ?? 'GET';
  const found = options.routes
    .map((route) => ({
      route,
      params: route.method === method ? match(route.pattern, url.pathname) : undefined,
    }))
    .find((candidate) => candidate.params !== undefined);
  if (!found?.params) throw new HttpError(404, 'NOT_FOUND', 'Không có đường dẫn này');
  const { route, params } = found;
  if (route.access === 'dev' && !options.faults)
    throw new HttpError(404, 'NOT_FOUND', 'Không có đường dẫn này');
  const body = await readBody(incoming);
  if (route.access === 'hmac') {
    const header = (name: string) => {
      const value = incoming.headers[name];
      return typeof value === 'string' ? value : undefined;
    };
    const valid = verifyGatewayRequest(options.hmacSecret, {
      method,
      path: url.pathname + url.search,
      body,
      timestamp: header(TIMESTAMP_HEADER),
      signature: header(SIGNATURE_HEADER),
    });
    if (!valid)
      throw new HttpError(401, 'BAD_SIGNATURE', 'Chữ ký HMAC không hợp lệ hoặc đã quá hạn');
  }
  const fault = route.access === 'dev' ? undefined : options.faults?.take(route.group);
  if (fault?.mode === 'delay') await sleep(fault.delayMs);
  if (fault?.mode === 'timeout') {
    await sleep(fault.delayMs);
    incoming.socket.destroy();
    return;
  }
  if (fault?.mode === 'reject')
    throw new HttpError(503, 'GATEWAY_REJECTED', 'Hệ thống mô phỏng từ chối theo kịch bản lỗi');
  const reply = await route.handle({
    method,
    path: url.pathname,
    query: url.searchParams,
    params,
    body,
    duplicate: fault?.mode === 'duplicate',
  });
  send(response, reply);
}

export function createGatewayServer(options: ServerOptions) {
  return createServer((incoming, response) => {
    dispatch(options, incoming, response).catch((error: unknown) => {
      if (error instanceof HttpError) {
        send(response, problem(error));
        return;
      }
      options.log({
        level: 'error',
        message: error instanceof Error ? error.message : String(error),
        path: incoming.url,
      });
      send(response, problem(new HttpError(500, 'INTERNAL', 'Lỗi nội bộ của hệ thống mô phỏng')));
    });
  });
}
