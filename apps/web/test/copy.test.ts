import { DOMAIN_ERRORS } from '@land/domain';
import { describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '../src/api/client.js';
import { formatDateTime, money } from '../src/copy/format.js';
import { explain } from '../src/copy/problems.js';

describe('cách hiển thị', () => {
  it('writes money and Vietnam time the way the prompt asks', () => {
    expect(money('3000000000')).toBe('3.000.000.000 ₫');
    expect(formatDateTime('2026-12-22T17:30:00.000Z')).toBe('23/12/2026 00:30');
  });

  it('gives every API error a sentence and a next step', async () => {
    for (const code of Object.keys(DOMAIN_ERRORS)) {
      const explanation = explain(new ApiError(400, code, 'x', {}));
      expect(explanation.action, code).not.toBe('');
    }
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(api('GET /me')).rejects.toThrow('Không kết nối được với máy chủ.');
  });
});
