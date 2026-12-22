import { repoRoot } from './repo-paths.js';
import { generateDatabaseTypes } from '@land/db/dev';
import { checkAbiSync } from './wiring/abi-sync.js';
import { checkApiCallers } from './wiring/api-callers.js';
import { checkApiRoutes } from './wiring/api-routes.js';
import { checkContractErrors } from './wiring/contract-errors.js';
import { checkEnumSync } from './wiring/enum-sync.js';
import { checkEnvVars } from './wiring/env-vars.js';
import { checkEventCoverage } from './wiring/event-coverage.js';
import { checkRoleSync } from './wiring/role-sync.js';
import { checkTableUsage } from './wiring/table-usage.js';
import { checkTraceabilityFile } from './wiring/traceability.js';
import { checkWebLinks } from './wiring/web-links.js';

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
    code: 'W03',
    title: 'Mỗi lỗi tùy chỉnh của hợp đồng có mã ở domain và câu tiếng Việt ở web',
    run: checkContractErrors,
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
    code: 'W06',
    title: 'Mỗi bảng được ít nhất một repository, bộ xử lý indexer hoặc seed dùng tới',
    run: checkTableUsage,
  },
  {
    code: 'W07',
    title: 'Mỗi route API có trong openapi.json, có khai báo quyền và có test',
    run: checkApiRoutes,
  },
  {
    code: 'W08',
    title: 'Mỗi route API được web, mock-gateway hoặc e2e gọi, hoặc có lý do giữ lại',
    run: checkApiCallers,
  },
  {
    code: 'W09',
    title: 'Mỗi liên kết trên web trỏ tới một trang của router và mỗi trang có đường vào',
    run: checkWebLinks,
  },
  {
    code: 'W10',
    title: 'Biến môi trường trong mã, schema và .env.example là cùng một tập',
    run: checkEnvVars,
  },
  {
    code: 'W11',
    title: 'Mỗi use case UC01–UC24 có route, trang và test có thật trong TRACEABILITY.md',
    run: checkTraceabilityFile,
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
