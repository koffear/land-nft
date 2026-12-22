import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { listSourceFiles, toRepoPath } from '../repo-paths.js';

const VITE_BUILTINS = new Set(['MODE', 'DEV', 'PROD', 'SSR', 'BASE_URL']);
// The e2e package is test code as a whole: its variables pass between Playwright processes, not into an app.
const TEST_FILE = /(\.(test|spec)\.tsx?$)|([\\/]e2e[\\/])/;

function captureAll(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));
}

export function parseEnvExample(text: string): Set<string> {
  return new Set(captureAll(text, /^([A-Z][A-Z0-9_]*)=/gm));
}

// Convention: every env.ts holds one z.object literal with one variable per indented line.
export function parseSchemaKeys(text: string): Set<string> {
  return new Set(captureAll(text, /^\s+([A-Z][A-Z0-9_]*)\s*:/gm));
}

export function parseComposeVars(text: string): Set<string> {
  return new Set(captureAll(text, /\$\{([A-Z][A-Z0-9_]*)/g));
}

/** Hardhat 3 reads secrets through configVariable('NAME'), from the keystore or the environment. */
export function parseConfigVariables(text: string): Set<string> {
  return new Set(captureAll(text, /configVariable\(\s*['"]([A-Z][A-Z0-9_]*)['"]/g));
}

export function parseCodeUsage(text: string): Set<string> {
  return new Set([
    ...captureAll(text, /process\.env\.([A-Z][A-Z0-9_]*)/g),
    ...captureAll(text, /process\.env\[['"]([A-Z][A-Z0-9_]*)['"]\]/g),
    ...captureAll(text, /import\.meta\.env\.([A-Z][A-Z0-9_]*)/g).filter(
      (name) => !VITE_BUILTINS.has(name),
    ),
  ]);
}

export interface EnvSources {
  example: ReadonlySet<string>;
  schema: ReadonlySet<string>;
  compose: ReadonlySet<string>;
  hardhat: ReadonlySet<string>;
  /** Variable name mapped to the first file that reads it. */
  used: ReadonlyMap<string, string>;
}

export function compareEnvSources({
  example,
  schema,
  compose,
  hardhat,
  used,
}: EnvSources): string[] {
  const declared = new Set([...schema, ...compose, ...hardhat]);
  const problems: string[] = [];
  for (const name of example) {
    if (!declared.has(name)) {
      problems.push(
        `${name} có trong .env.example nhưng không schema, docker-compose hay hardhat.config nào dùng`,
      );
    }
  }
  for (const name of declared) {
    if (!example.has(name)) {
      problems.push(
        `${name} được khai báo trong schema, docker-compose hoặc hardhat.config nhưng thiếu ở .env.example`,
      );
    }
  }
  for (const [name, file] of used) {
    if (!schema.has(name)) {
      problems.push(`${file} đọc ${name} nhưng biến này không có trong schema môi trường nào`);
    }
  }
  return problems.sort();
}

function readIfExists(path: string): string {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

export function checkEnvVars(root: string): string[] {
  const schema = new Set<string>();
  const used = new Map<string, string>();
  for (const file of listSourceFiles(root, ['.ts', '.tsx'])) {
    const text = readFileSync(file, 'utf8');
    if (basename(file) === 'env.ts') {
      for (const name of parseSchemaKeys(text)) schema.add(name);
    }
    if (TEST_FILE.test(file)) continue;
    for (const name of parseCodeUsage(text)) {
      if (!used.has(name)) used.set(name, toRepoPath(root, file));
    }
  }
  return compareEnvSources({
    example: parseEnvExample(readIfExists(join(root, '.env.example'))),
    schema,
    compose: parseComposeVars(readIfExists(join(root, 'infra', 'docker-compose.yml'))),
    hardhat: parseConfigVariables(readIfExists(join(root, 'contracts', 'hardhat.config.ts'))),
    used,
  });
}
