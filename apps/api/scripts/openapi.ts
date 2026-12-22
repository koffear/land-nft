import 'reflect-metadata';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as domain from '@land/domain';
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
    code: {
      type: 'string',
      enum: [...Object.keys(domain.DOMAIN_ERRORS), 'INTERNAL', 'HTTP_ERROR'],
    },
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
/** The web client's route table: the same routes, typed with the shared Zod schemas by their export name. */
function schemaName(schema: z.ZodType | undefined): string | undefined {
  return schema && Object.entries(domain).find(([, value]) => value === schema)?.[0];
}

function typeOf(schema: z.ZodType | undefined, unnamed: string): string {
  if (!schema) return 'undefined';
  const name = schemaName(schema);
  return name ? `z.input<typeof schemas.${name}>` : unnamed;
}

function webRoutes(): string {
  const entries = routes.map((route) => {
    const names = [...route.path.matchAll(/:(\w+)/g)].map((match) => `${match[1] ?? ''}: string`);
    return `  '${route.method} /${route.path.replace(/^\//, '')}': {
    params: ${names.length > 0 ? `{ ${names.join('; ')} }` : 'Record<never, never>'};
    query: ${typeOf(route.query, 'Record<string, string>')};
    body: ${typeOf(route.body, 'Record<string, unknown>')};
  };`;
  });
  return `// Sinh bởi apps/api/scripts/openapi.ts từ bảng route của API. Không sửa tay: chạy pnpm generate.
import type * as schemas from '@land/domain';
import type { z } from 'zod';

export interface ApiRoutes {
${entries.join('\n')}
}
`;
}

const outputs = [
  { file: target, text: `${JSON.stringify(document, null, 2)}\n` },
  {
    file: fileURLToPath(new URL('../../web/src/api/routes.generated.ts', import.meta.url)),
    text: webRoutes(),
  },
];
if (process.argv.includes('--check')) {
  for (const { file, text } of outputs) {
    if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
      console.error(`${file} cũ so với mã nguồn: chạy pnpm generate`);
      process.exitCode = 1;
    }
  }
} else {
  for (const { file, text } of outputs) writeFileSync(file, text);
  console.log(`Đã ghi ${routes.length} route vào ${outputs.map(({ file }) => file).join(', ')}`);
}
