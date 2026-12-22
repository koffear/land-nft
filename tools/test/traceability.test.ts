import { describe, expect, it } from 'vitest';
import { checkTraceability } from '../src/wiring/traceability.js';

const known = {
  routes: new Set(['GET /deals/:id']),
  pages: new Set(['/giao-dich/:id']),
  fileExists: (path: string) => path === 'e2e/tests/1-sale.spec.ts',
};
const row = (useCase: string, cells: string) => `| ${useCase} | Việc | Bắt buộc | ${cells} |`;
const fullTable = (rowFor: (useCase: string) => string) =>
  Array.from({ length: 24 }, (_, index) => rowFor(`UC${String(index + 1).padStart(2, '0')}`)).join(
    '\n',
  );

describe('W11 truy vết use case', () => {
  it('passes when every use case names a real route, page and test', () => {
    const table = fullTable((useCase) =>
      row(useCase, '`GET /deals/:id` | `/giao-dich/:id` | `e2e/tests/1-sale.spec.ts` | '),
    );
    expect(checkTraceability(table, known)).toEqual([]);
  });

  it('reports a missing row, unknown names and a page gap without a reason', () => {
    const table = [
      row('UC01', '`GET /ghost` | `/khong-co` | `e2e/tests/0-none.spec.ts` | '),
      row('UC02', '`GET /deals/:id` | | `e2e/tests/1-sale.spec.ts` | '),
      row('UC03', '`GET /deals/:id` | | `e2e/tests/1-sale.spec.ts` | Không có trang: cờ tắt'),
    ].join('\n');
    const problems = checkTraceability(table, known);
    expect(problems).toEqual(
      expect.arrayContaining([
        'UC01: route GET /ghost không có trong openapi.json',
        'UC01: trang /khong-co không có trong PATHS',
        'UC01: test e2e/tests/0-none.spec.ts không có',
        'UC02: không có trang, cũng không nêu lý do',
        'UC04: thiếu dòng trong docs/TRACEABILITY.md',
      ]),
    );
    expect(problems.some((problem) => problem.startsWith('UC03'))).toBe(false);
  });
});
