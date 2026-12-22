import { describe, expect, it } from 'vitest';
import { parseCopyKeys } from '../src/wiring/contract-errors.js';
import { checkLinks } from '../src/wiring/web-links.js';
import { parseSolidityErrors } from '../src/wiring/source-parsers.js';

const paths = `export const PATHS = {
  home: '/',
  deal: '/giao-dich/:id',
  share: '/chia-se/:token',
  audit: '/kiem-toan',
} as const;`;

describe('W09 liên kết web', () => {
  it('passes when every page is linked and every link is a page', () => {
    expect(
      checkLinks({
        paths,
        web: [
          {
            file: 'a.tsx',
            text: `<Link to={pathTo('deal', { id })}/> { page: 'audit', label: 'x' }`,
          },
        ],
        api: [{ file: 'b.ts', text: 'new URL(`/chia-se/${token}`, this.env.WEB_ORIGIN)' }],
      }),
    ).toEqual([]);
  });

  it('reports a link to nowhere, an unknown page name and an unreachable page', () => {
    const problems = checkLinks({
      paths,
      web: [{ file: 'a.tsx', text: `<a href="/khong-co">x</a> pathTo('ghost')` }],
      api: [],
    });
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringContaining('/khong-co'),
        expect.stringContaining('ghost'),
        expect.stringContaining('trang deal'),
        expect.stringContaining('trang share'),
      ]),
    );
  });
});

describe('W03 lỗi hợp đồng', () => {
  it('reads Solidity error names and web copy keys', () => {
    expect(
      parseSolidityErrors(
        '    error BadState(State current);\n    error NotParty();\n    // error Hidden();',
      ),
    ).toEqual(['BadState', 'NotParty']);
    expect(
      parseCopyKeys(
        "export const CONTRACT_ERROR_COPY = {\n  BadState: {\n    message: 'x',\n  },\n  NotParty: { message: 'y' },\n};",
      ),
    ).toEqual(['BadState', 'NotParty']);
  });
});
