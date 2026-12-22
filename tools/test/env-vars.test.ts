import { describe, expect, it } from 'vitest';
import {
  compareEnvSources,
  parseCodeUsage,
  parseComposeVars,
  parseConfigVariables,
  parseEnvExample,
  parseSchemaKeys,
} from '../src/wiring/env-vars.js';

describe('env var parsers', () => {
  it('reads keys from .env.example and ignores comments', () => {
    expect(parseEnvExample('# note\nDATABASE_URL=postgres://x\n\nPORT=3000\n')).toEqual(
      new Set(['DATABASE_URL', 'PORT']),
    );
  });

  it('reads one key per line from a z.object literal', () => {
    const schema =
      'export const env = z.object({\n  DATABASE_URL: z.url(),\n  PORT: z.coerce.number(),\n}).parse(process.env);';
    expect(parseSchemaKeys(schema)).toEqual(new Set(['DATABASE_URL', 'PORT']));
  });

  it('reads ${VAR} references with defaults from compose files', () => {
    expect(
      parseComposeVars('ports: ["${PG_PORT:-5432}:5432"]\nuser: ${PG_USER:?required}'),
    ).toEqual(new Set(['PG_PORT', 'PG_USER']));
  });

  it('reads Hardhat configVariable names', () => {
    const config =
      'url: configVariable(\'SEPOLIA_RPC_URL\'), accounts: [configVariable("KEY", { default: "x" })]';
    expect(parseConfigVariables(config)).toEqual(new Set(['SEPOLIA_RPC_URL', 'KEY']));
  });

  it('reads process.env and import.meta.env usage but skips Vite built-ins', () => {
    const code = "process.env.A; process.env['B']; import.meta.env.VITE_C; import.meta.env.DEV;";
    expect(parseCodeUsage(code)).toEqual(new Set(['A', 'B', 'VITE_C']));
  });
});

describe('compareEnvSources', () => {
  it('passes when all sources agree', () => {
    const problems = compareEnvSources({
      example: new Set(['A', 'PG']),
      schema: new Set(['A']),
      compose: new Set(['PG']),
      hardhat: new Set(),
      used: new Map([['A', 'apps/api/src/env.ts']]),
    });
    expect(problems).toEqual([]);
  });

  it('reports each kind of mismatch with the variable name', () => {
    const problems = compareEnvSources({
      example: new Set(['STALE']),
      schema: new Set(['MISSING']),
      compose: new Set(),
      hardhat: new Set(),
      used: new Map([['ROGUE', 'apps/api/src/main.ts']]),
    });
    expect(problems).toHaveLength(3);
    expect(problems.join('\n')).toMatch(/STALE.*\.env\.example/);
    expect(problems.join('\n')).toMatch(/MISSING.*thiếu/);
    expect(problems.join('\n')).toMatch(/apps\/api\/src\/main\.ts đọc ROGUE/);
  });
});
