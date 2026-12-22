import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { listSourceFiles, repoRoot, toRepoPath } from '../src/repo-paths.js';

// Rule 8: the backend holds no user or officer key. Only the mock bank in mock-gateway signs.
const SIGNING = /privateKeyToAccount|mnemonicToAccount|PRIVATE_KEY|signTransaction|\bmnemonic\b/;
const BACKEND = ['apps/api/src/', 'apps/indexer/src/'];

describe('khóa riêng ở backend', () => {
  it('no API or indexer source signs or reads a private key', () => {
    const offenders = listSourceFiles(repoRoot, ['.ts'])
      .map((file) => toRepoPath(repoRoot, file))
      .filter((path) => BACKEND.some((dir) => path.startsWith(dir)))
      .filter((path) => SIGNING.test(readFileSync(`${repoRoot}/${path}`, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
