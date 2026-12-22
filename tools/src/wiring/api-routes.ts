import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

/** The role matrix calls every route by reading openapi.json, so it does not count as a test of that route. */
const GENERIC_TESTS = new Set(['role-matrix.test.ts']);

export function routesOf(openapi: {
  paths: Record<string, Record<string, { 'x-access'?: unknown }>>;
}) {
  return Object.entries(openapi.paths).flatMap(([path, operations]) =>
    Object.entries(operations).map(([method, operation]) => ({
      route: `${method.toUpperCase()} ${path.replace(/\{(\w+)\}/g, ':$1')}`,
      declared: operation['x-access'] !== undefined,
    })),
  );
}

/** W07: openapi.json is current, every route declares who may call it, and a test names it. */
export function checkApiRoutes(root: string): string[] {
  const api = join(root, 'apps', 'api');
  const generated = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/openapi.ts', '--check'],
    { cwd: api, encoding: 'utf8' },
  );
  if (generated.status !== 0)
    return [generated.stderr.trim().split('\n').at(-1) ?? 'scripts/openapi.ts --check thất bại'];
  const openapi = JSON.parse(
    readFileSync(join(root, 'docs', 'openapi.json'), 'utf8'),
  ) as Parameters<typeof routesOf>[0];
  // The API tests also reach routes through @land/devstack helpers (registerCitizen, mintParcel), so those count.
  const read = (dir: string) =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.ts') && !GENERIC_TESTS.has(basename(name)))
      .map((name) => readFileSync(join(dir, name), 'utf8'));
  const tests = [
    ...read(join(api, 'test')),
    ...read(join(root, 'packages', 'devstack', 'src')),
  ].join('\n');
  return routesOf(openapi).flatMap(({ route, declared }) => [
    ...(declared ? [] : [`${route}: thiếu x-access`]),
    ...(tests.includes(`'${route}'`)
      ? []
      : [
          `${route}: chưa có test nào trong apps/api/test hay helper của @land/devstack gọi route này`,
        ]),
  ]);
}
