import { readdirSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

const SOURCE_ROOTS = ['contracts', 'packages', 'apps', 'tools', 'e2e'];
const SKIPPED_DIRS = new Set(['node_modules', 'dist', 'coverage', 'artifacts', 'cache', '.git']);

export function listSourceFiles(root: string, extensions: readonly string[]): string[] {
  const found: string[] = [];
  const visit = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) visit(path);
      } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
        found.push(path);
      }
    }
  };
  for (const top of SOURCE_ROOTS) {
    const dir = join(root, top);
    if (existsSync(dir)) visit(dir);
  }
  return found;
}

export function toRepoPath(root: string, file: string): string {
  return relative(root, file).split(sep).join('/');
}
