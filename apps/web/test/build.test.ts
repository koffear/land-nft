// @vitest-environment node
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const MNEMONIC = 'test test test test test test test test test test test junk';
const outDirs: string[] = [];

async function bundle(demo: 'true' | 'false'): Promise<string> {
  process.env.VITE_DEMO_MODE = demo;
  const outDir = await mkdtemp(join(tmpdir(), 'land-web-'));
  outDirs.push(outDir);
  await build({ root, logLevel: 'silent', build: { outDir, emptyOutDir: true } });
  const files = await readdir(join(outDir, 'assets'));
  const texts = await Promise.all(
    files.map((file) => readFile(join(outDir, 'assets', file), 'utf8')),
  );
  return files.join('\n') + texts.join('\n');
}

afterAll(async () => {
  await Promise.all(outDirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('bản build', () => {
  it('leaves the demo accounts out of a normal build (prompt 11.3)', async () => {
    const normal = await bundle('false');
    expect(normal).not.toContain('demo-accounts');
    expect(normal).not.toContain(MNEMONIC);
  }, 120_000);

  it('includes them only when demo mode is on, so the check above can fail', async () => {
    expect(await bundle('true')).toContain(MNEMONIC);
  }, 120_000);
});
