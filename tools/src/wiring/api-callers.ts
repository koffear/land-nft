import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listSourceFiles, toRepoPath } from '../repo-paths.js';
import { routesOf } from './api-routes.js';

/** Routes no portal page, gateway or scenario calls, each with the reason it stays. */
const UNCALLED: Record<string, string> = {
  'GET /listings': 'tin rao tắt mặc định (FEATURE_LISTINGS, DECISIONS T23), test ở apps/api',
  'POST /listings': 'tin rao tắt mặc định (FEATURE_LISTINGS, DECISIONS T23), test ở apps/api',
  'PATCH /listings/:id': 'tin rao tắt mặc định (FEATURE_LISTINGS, DECISIONS T23), test ở apps/api',
  'GET /auth/vneid/callback':
    'trình duyệt được trang VNeID mô phỏng chuyển về; mọi lần đăng nhập trong e2e đi qua route này',
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A call either names the route key ('GET /deals/:id') or builds its path ('/deals/${id}'). */
export function isCalled(route: string, text: string, pathIsShared: boolean) {
  if (text.includes(`'${route}'`)) return true;
  const [method = '', path = ''] = route.split(' ');
  const pattern = path
    .split(/(:\w+)/)
    .map((part) => (part.startsWith(':') ? String.raw`\$\{[^}]+\}` : escape(part)))
    .join('');
  // A path several methods share counts only with its method written next to it, as apiAs(page, 'POST', `...`).
  const prefix = pathIsShared ? `'${method}',\\s*` : '';
  return new RegExp(`${prefix}['\`]${pattern}['\`?]`).test(text);
}

export function checkCallers(routes: string[], text: string): string[] {
  const methodsPerPath = new Map<string, number>();
  for (const route of routes) {
    const path = route.split(' ')[1] ?? '';
    methodsPerPath.set(path, (methodsPerPath.get(path) ?? 0) + 1);
  }
  return routes.flatMap((route) => {
    const called = isCalled(route, text, (methodsPerPath.get(route.split(' ')[1] ?? '') ?? 0) > 1);
    if (route in UNCALLED)
      return called ? [`${route}: đã có nơi gọi, bỏ khỏi danh sách miễn trong api-callers.ts`] : [];
    return called
      ? []
      : [`${route}: web, mock-gateway và e2e đều không gọi; xóa route hoặc ghi lý do`];
  });
}

/** W08: every API route is called by the web, the mock gateway or an e2e scenario. */
export function checkApiCallers(root: string): string[] {
  const openapi = JSON.parse(
    readFileSync(join(root, 'docs', 'openapi.json'), 'utf8'),
  ) as Parameters<typeof routesOf>[0];
  // Type maps list every route without calling it; the demo seed in @land/devstack runs in e2e setup.
  const callers = ['apps/web/src/', 'apps/mock-gateway/src/', 'e2e/', 'packages/devstack/src/'];
  const text = listSourceFiles(root, ['.ts', '.tsx'])
    .filter((file) => {
      const path = toRepoPath(root, file);
      return (
        callers.some((dir) => path.startsWith(dir)) && !/responses\.ts$|\.generated\.ts$/.test(path)
      );
    })
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
  return checkCallers(
    routesOf(openapi).map(({ route }) => route),
    text,
  );
}
