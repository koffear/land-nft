import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { routesOf } from './api-routes.js';
import { parsePaths } from './web-links.js';

const USE_CASES = Array.from(
  { length: 24 },
  (_, index) => `UC${String(index + 1).padStart(2, '0')}`,
);
const ROUTE = /^(GET|POST|PATCH|PUT|DELETE) \//;
const TEST_FILE = /\.(test|spec)\.tsx?$|\.t\.sol$/;

interface Known {
  routes: ReadonlySet<string>;
  pages: ReadonlySet<string>;
  fileExists: (path: string) => boolean;
}

const codeSpans = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? '');

/** Every row names real routes, pages and test files; a row without a page says why in its notes. */
export function checkTraceability(markdown: string, known: Known): string[] {
  const rows = new Map(
    markdown
      .split('\n')
      .filter((line) => /^\| UC\d\d /.test(line))
      .map((line) => {
        const cells = line.split('|').map((cell) => cell.trim());
        return [cells[1] ?? '', cells] as const;
      }),
  );
  return USE_CASES.flatMap((useCase) => {
    const cells = rows.get(useCase);
    if (!cells) return [`${useCase}: thiếu dòng trong docs/TRACEABILITY.md`];
    const [routes, pages, tests] = [cells[4], cells[5], cells[6]].map((cell) =>
      codeSpans(cell ?? ''),
    );
    const problems = [
      ...(routes?.length ? [] : ['không có route']),
      ...(tests?.length ? [] : ['không có test']),
      ...(pages?.length || (cells[7] ?? '').includes('Không có trang')
        ? []
        : ['không có trang, cũng không nêu lý do']),
      ...(routes ?? []).flatMap((route) =>
        ROUTE.test(route) && known.routes.has(route)
          ? []
          : [`route ${route} không có trong openapi.json`],
      ),
      ...(pages ?? []).flatMap((page) =>
        known.pages.has(page) ? [] : [`trang ${page} không có trong PATHS`],
      ),
      ...(tests ?? []).flatMap((test) =>
        TEST_FILE.test(test) && known.fileExists(test) ? [] : [`test ${test} không có`],
      ),
    ];
    return problems.map((problem) => `${useCase}: ${problem}`);
  });
}

/** W11: docs/TRACEABILITY.md covers UC01–UC24 with routes, pages and tests that exist. */
export function checkTraceabilityFile(root: string): string[] {
  const openapi = JSON.parse(
    readFileSync(join(root, 'docs', 'openapi.json'), 'utf8'),
  ) as Parameters<typeof routesOf>[0];
  return checkTraceability(readFileSync(join(root, 'docs', 'TRACEABILITY.md'), 'utf8'), {
    routes: new Set(routesOf(openapi).map(({ route }) => route)),
    pages: new Set(
      parsePaths(
        readFileSync(join(root, 'apps', 'web', 'src', 'app', 'paths.ts'), 'utf8'),
      ).values(),
    ),
    fileExists: (path) => existsSync(join(root, path)),
  });
}
