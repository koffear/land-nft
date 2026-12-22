import { repoRoot } from './repo-paths.js';
import { checkAbiSync } from './wiring/abi-sync.js';
import { checkEnvVars } from './wiring/env-vars.js';

interface WiringCheck {
  code: string;
  title: string;
  run: (root: string) => string[];
}

const checks: WiringCheck[] = [
  {
    code: 'W01',
    title: 'ABI trong @land/chain trùng với bản biên dịch của hợp đồng',
    run: checkAbiSync,
  },
  {
    code: 'W10',
    title: 'Biến môi trường trong mã, schema và .env.example là cùng một tập',
    run: checkEnvVars,
  },
];

let failed = 0;
for (const check of checks) {
  const problems = check.run(repoRoot);
  if (problems.length === 0) {
    console.log(`ĐẠT ${check.code} ${check.title}`);
    continue;
  }
  failed += 1;
  console.error(`LỖI ${check.code} ${check.title}`);
  for (const problem of problems) console.error(`    - ${problem}`);
}

if (failed > 0) {
  console.error(`${failed}/${checks.length} kiểm tra liên kết không đạt.`);
  process.exitCode = 1;
}
