import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listSourceFiles } from '../repo-paths.js';

interface LinkSources {
  /** apps/web/src/app/paths.ts */
  paths: string;
  web: readonly { file: string; text: string }[];
  api: readonly { file: string; text: string }[];
}

/** The only page a visitor reaches by typing the address. */
const ENTRY_PAGES = new Set(['home']);

export function parsePaths(source: string): Map<string, string> {
  const block = /PATHS = \{([^}]*)\}/.exec(source)?.[1];
  if (block === undefined) throw new Error('không tìm thấy PATHS');
  return new Map(
    [...block.matchAll(/(\w+): '([^']+)'/g)].map((match) => [match[1] ?? '', match[2] ?? '']),
  );
}

const matcher = (pattern: string) => new RegExp(`^${pattern.replace(/:\w+/g, '[^/]+')}$`);

/** W09: every link the web or the API writes is a router path, and every page has a way in. */
export function checkLinks(sources: LinkSources): string[] {
  const paths = parsePaths(sources.paths);
  const patterns = [...paths].map(([name, pattern]) => ({ name, test: matcher(pattern) }));
  const problems: string[] = [];
  const reached = new Set(ENTRY_PAGES);
  const literal = (file: string, href: string) => {
    const path = href.split('?')[0] ?? href;
    const page = patterns.find((candidate) => candidate.test.test(path));
    if (page) reached.add(page.name);
    else problems.push(`${file}: liên kết ${href} không khớp trang nào trong PATHS`);
  };
  for (const { file, text } of sources.web) {
    for (const match of text.matchAll(/\b(?:to|href)=["']([/][^"']*)["']/g))
      literal(file, match[1] ?? '');
    for (const match of text.matchAll(/(?:pathTo\(|page: |target(?:=| = ))['"](\w+)['"]/g)) {
      const name = match[1] ?? '';
      if (paths.has(name)) reached.add(name);
      else problems.push(`${file}: ${name} không phải tên trang trong PATHS`);
    }
  }
  for (const { file, text } of sources.api) {
    for (const match of text.matchAll(/new URL\(\s*[`'](\/[^`'?]*)[^)]*WEB_ORIGIN/g))
      literal(file, (match[1] ?? '').replace(/\$\{[^}]*\}/g, 'x'));
  }
  for (const name of paths.keys())
    if (!reached.has(name))
      problems.push(`trang ${name} (${paths.get(name) ?? ''}) không có liên kết nào dẫn tới`);
  return problems;
}

export function checkWebLinks(root: string): string[] {
  const read = (dir: string, skip: readonly string[]) =>
    listSourceFiles(root, ['.ts', '.tsx'])
      .filter(
        (file) => file.startsWith(join(root, dir)) && !skip.some((name) => file.endsWith(name)),
      )
      .map((file) => ({ file: file.slice(root.length), text: readFileSync(file, 'utf8') }));
  return checkLinks({
    paths: readFileSync(join(root, 'apps', 'web', 'src', 'app', 'paths.ts'), 'utf8'),
    web: read(join('apps', 'web', 'src'), ['paths.ts', 'router.tsx', 'routes.generated.ts']),
    api: read(join('apps', 'api', 'src'), []),
  });
}
