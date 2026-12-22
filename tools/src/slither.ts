import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repoRoot } from './repo-paths.js';

// Slither walks up to foundry.toml and then needs `forge`; a copy of the sources outside the repo
// compiles with plain solc and keeps spaces and Vietnamese letters out of the solc paths.
const contracts = join(repoRoot, 'contracts');
const work = mkdtempSync(join(tmpdir(), 'land-slither-'));
const ARGS = [
  '--compile-force-framework',
  'solc',
  '--solc-remaps',
  '@openzeppelin/contracts/=lib/@openzeppelin/contracts/',
  // Same compiler settings as hardhat.config.ts.
  '--solc-args',
  '--evm-version osaka --optimize --optimize-runs 200',
  '--filter-paths',
  'lib/',
  '--exclude-informational',
  '--exclude-optimization',
  // Deadlines are days apart (fundBy, notarizeBy, identity validity); a block's few seconds of drift do not matter.
  '--exclude',
  'timestamp',
  '--json',
  '-',
];

try {
  cpSync(join(contracts, 'src'), join(work, 'src'), { recursive: true });
  cpSync(
    // pnpm links the package; copy its files, not the link.
    realpathSync(join(contracts, 'node_modules', '@openzeppelin', 'contracts')),
    join(work, 'lib', '@openzeppelin', 'contracts'),
    { recursive: true },
  );
  let found = 0;
  for (const file of readdirSync(join(work, 'src')).filter((name) => name.endsWith('.sol'))) {
    const run = spawnSync('slither', [`src/${file}`, ...ARGS], { cwd: work, encoding: 'utf8' });
    if (run.error)
      throw new Error(
        `Không chạy được slither (pip install slither-analyzer solc-select): ${run.error.message}`,
      );
    if (!run.stdout.trim()) throw new Error(`slither ${file} không in kết quả:\n${run.stderr}`);
    const report = JSON.parse(run.stdout) as {
      success: boolean;
      error: string | null;
      results: { detectors?: { check: string; impact: string; description: string }[] };
    };
    if (!report.success) throw new Error(`slither ${file}: ${report.error ?? run.stderr}`);
    for (const finding of report.results.detectors ?? []) {
      found += 1;
      console.error(
        `LỖI ${file} ${finding.impact} ${finding.check}: ${finding.description.trim()}`,
      );
    }
  }
  if (found > 0) process.exitCode = 1;
  else
    console.log(
      'ĐẠT Slither: không có phát hiện mức thấp, trung bình hay cao (trừ timestamp, xem ghi chú trên)',
    );
} finally {
  rmSync(work, { recursive: true, force: true });
}
