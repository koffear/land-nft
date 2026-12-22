import 'reflect-metadata';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DOMAIN_ERRORS } from '@land/domain';
import { z } from 'zod';
import { FEATURE_MODULES } from '../src/app.module.js';
import {
  assertAccessDeclared,
  controllersOf,
  listRoutes,
  type RouteEntry,
} from '../src/core/route-table.js';

// docs/openapi.json is generated from the Zod schemas the routes validate with (prompt 9.3);
// `pnpm generate` rewrites it; `--check` (W07) fails when the committed file differs.

const target = fileURLToPath(new URL('../../../docs/openapi.json', import.meta.url));
const jsonSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });

const problem = {
  type: 'object',
  required: ['type', 'title', 'status', 'code', 'requestId'],
  properties: {
    type: { type: 'string' },
    title: { type: 'string' },
    status: { type: 'integer' },
    code: { type: 'string', enum: [...Object.keys(DOMAIN_ERRORS), 'INTERNAL', 'HTTP_ERROR'] },
    detail: { type: 'object', additionalProperties: { type: 'string' } },
    requestId: { type: 'string' },
  },
};

function operation(route: RouteEntry) {
  const pathParams = [...route.path.matchAll(/:(\w+)/g)].map((match) => ({
    name: match[1],
    in: 'path',
    required: true,
    schema: { type: 'string' },
  }));
  const query = route.query ? jsonSchema(route.query) : undefined;
  const queryParams = Object.entries((query?.properties ?? {}) as Record<string, object>).map(
    ([name, schema]) => ({
      name,
      in: 'query',
      required: Array.isArray(query?.required) && query.required.includes(name),
      schema,
    }),
  );
  return {
    operationId: `${route.controller.replace(/Controller$/, '')}_${route.handler}`,
    'x-access': route.access,
    ...(pathParams.length + queryParams.length > 0 && {
      parameters: [...pathParams, ...queryParams],
    }),
    ...(route.body && {
      requestBody: {
        required: true,
        content: { 'application/json': { schema: jsonSchema(route.body) } },
      },
    }),
    responses: {
      '200': { description: 'Thành công', content: { 'application/json': { schema: {} } } },
      default: {
        description: 'Lỗi theo RFC 9457',
        content: {
          'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } },
        },
      },
    },
  };
}

const routes = listRoutes(controllersOf(FEATURE_MODULES)).sort(
  (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method),
);
assertAccessDeclared(routes);
const paths: Record<string, Record<string, unknown>> = {};
for (const route of routes) {
  const path = route.path.replace(/:(\w+)/g, '{$1}');
  paths[path] = { ...paths[path], [route.method.toLowerCase()]: operation(route) };
}
const document = {
  openapi: '3.1.0',
  info: {
    title: 'Land NFT API',
    version: '0.1.0',
    description: 'Bản mô phỏng học thuật. Không có giá trị pháp lý.',
  },
  paths,
  components: { schemas: { Problem: problem } },
};
const text = `${JSON.stringify(document, null, 2)}\n`;
if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== text) {
    console.error('docs/openapi.json cũ so với mã nguồn: chạy pnpm generate');
    process.exitCode = 1;
  }
} else {
  writeFileSync(target, text);
  console.log(`Đã ghi ${routes.length} route vào ${target}`);
}
