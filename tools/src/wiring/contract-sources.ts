import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ContractName } from '@land/domain';

export function readContract(root: string, name: ContractName): string {
  return readFileSync(join(root, 'contracts', 'src', `${name}.sol`), 'utf8');
}

/** All migrations in file order: later ones may alter types created by earlier ones. */
export function readMigrations(root: string): string {
  const dir = join(root, 'packages', 'db', 'migrations');
  return readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .map(
      (file) => readFileSync(join(dir, file), 'utf8').split(/^\s*--\s*Down Migration/im)[0] ?? '',
    )
    .join('\n');
}

export function describeMismatch(
  label: string,
  expected: readonly unknown[],
  actual: readonly unknown[],
): string[] {
  return JSON.stringify(expected) === JSON.stringify(actual)
    ? []
    : [`${label}: mong đợi ${expected.join(', ')}; thực tế ${actual.join(', ')}`];
}
