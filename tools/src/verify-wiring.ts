import { repoRoot } from './repo-paths.js';
import { generateDatabaseTypes } from '@land/db/dev';
import { checkAbiSync } from './wiring/abi-sync.js';
import { checkApiRoutes } from './wiring/api-routes.js';
import { checkEnumSync } from './wiring/enum-sync.js';
import { checkEnvVars } from './wiring/env-vars.js';
import { checkEventCoverage } from './wiring/event-coverage.js';
import { checkRoleSync } from './wiring/role-sync.js';

interface WiringCheck {
  code: string;
  title: string;
  run: (root: string) => string[] | Promise<string[]>;
}

const checks: WiringCheck[] = [
  {
    code: 'W01',
    title: 'ABI trong @land/chain trùng với bản biên dịch của hợp đồng',
    run: checkAbiSync,
  },
  {
    code: 'W02',
    title: 'Mỗi sự kiện của bốn hợp đồng có bộ xử lý trong indexer hoặc lý do bỏ qua',
    run: checkEventCoverage,
  },
  {
    code: 'W04',
    title: 'State, ChangeKind và cờ hạn chế khớp giữa Solidity, CSDL và domain',
    run: checkEnumSync,
  },
  {
    code: 'W05',
    title: 'Kiểu CSDL sinh tự động khớp lược đồ sau khi chạy hết migration',
    run: async () => {
      const { ok, output } = await generateDatabaseTypes('verify');
      return ok
        ? []
        : [`${output.split('\n').at(-1) ?? output} — chạy pnpm --filter @land/db codegen`];
    },
  },
  {
    code: 'W07',
    title: 'Mỗi route API có trong openapi.json, có khai báo quyền và có test',
    run: checkApiRoutes,
  },
  {
    code: 'W10',
    title: 'Biến môi trường trong mã, schema và .env.example là cùng một tập',
    run: checkEnvVars,
  },
  {
    code: 'W12',
    title: 'Vai trò trong seed, domain và trên chuỗi là một danh sách',
    run: checkRoleSync,
  },
];

let failed = 0;
for (const check of checks) {
  const problems = await check.run(repoRoot);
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
