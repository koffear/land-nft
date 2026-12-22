import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTRACT_ERRORS, type ContractName } from '@land/domain';
import { readContract } from './contract-sources.js';
import { parseSolidityErrors } from './source-parsers.js';

const CONTRACTS: readonly ContractName[] = [
  'IdentityRegistry',
  'LandRegistry',
  'VNDSettlementToken',
  'LandEscrow',
];

/** Top-level keys of `CONTRACT_ERROR_COPY = { Name: { ... }, ... }` in the web copy file. */
export function parseCopyKeys(source: string): string[] {
  const start = source.indexOf('CONTRACT_ERROR_COPY');
  if (start === -1) throw new Error('không tìm thấy CONTRACT_ERROR_COPY');
  return [...source.slice(start).matchAll(/^ {2}([A-Z]\w*): \{/gm)].map((match) => match[1] ?? '');
}

/** W03: every custom error of the four contracts has a domain name and a Vietnamese sentence in web, and nothing extra. */
export function checkContractErrors(root: string): string[] {
  const solidity = new Set(
    CONTRACTS.flatMap((name) => parseSolidityErrors(readContract(root, name))),
  );
  const domain = new Set<string>(CONTRACT_ERRORS);
  const copy = new Set(
    parseCopyKeys(
      readFileSync(join(root, 'apps', 'web', 'src', 'copy', 'contract-errors.ts'), 'utf8'),
    ),
  );
  const missing = (from: Set<string>, into: Set<string>, where: string) =>
    [...from].filter((name) => !into.has(name)).map((name) => `${name}: thiếu trong ${where}`);
  return [
    ...missing(solidity, domain, '@land/domain CONTRACT_ERRORS'),
    ...missing(solidity, copy, 'apps/web CONTRACT_ERROR_COPY'),
    ...missing(domain, solidity, 'hợp đồng (tên thừa ở domain)'),
    ...missing(copy, solidity, 'hợp đồng (câu thừa ở web)'),
  ];
}
