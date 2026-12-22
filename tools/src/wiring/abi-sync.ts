import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DEPLOYED_CONTRACTS = [
  'IdentityRegistry',
  'LandRegistry',
  'VNDSettlementToken',
  'LandEscrow',
] as const;

const GENERATED_BODY = /export const \w+ = ([\s\S]*) as const;\s*$/;

/** Pulls the ABI array out of `export const xAbi = [...] as const;`. */
export function parseGeneratedAbi(source: string): unknown {
  const body = GENERATED_BODY.exec(source)?.[1];
  if (body === undefined) throw new Error('không đúng dạng `export const … = […] as const;`');
  return JSON.parse(body);
}

export function parseArtifactAbi(json: string): unknown {
  const artifact: unknown = JSON.parse(json);
  if (typeof artifact !== 'object' || artifact === null || !('abi' in artifact)) {
    throw new Error('artifact không có trường abi');
  }
  return artifact.abi;
}

export function checkAbiSync(root: string): string[] {
  const problems: string[] = [];
  for (const name of DEPLOYED_CONTRACTS) {
    const artifactPath = join(root, 'contracts', 'artifacts', 'src', `${name}.sol`, `${name}.json`);
    const generatedPath = join(root, 'packages', 'chain', 'src', 'abi', `${name}.generated.ts`);
    if (!existsSync(artifactPath)) {
      problems.push(`${name}: chưa biên dịch, chạy pnpm --filter @land/contracts build`);
      continue;
    }
    if (!existsSync(generatedPath)) {
      problems.push(`${name}: thiếu ABI sinh ra, chạy pnpm generate`);
      continue;
    }
    const compiled = JSON.stringify(parseArtifactAbi(readFileSync(artifactPath, 'utf8')));
    const generated = JSON.stringify(parseGeneratedAbi(readFileSync(generatedPath, 'utf8')));
    if (compiled !== generated) {
      problems.push(`${name}: ABI trong @land/chain khác bản biên dịch, chạy pnpm generate`);
    }
  }
  return problems;
}
