import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PATHS } from '../src/app/paths.js';
import { routes } from '../src/app/router.js';
import { renderAt, stubApi } from './harness.js';

describe('định tuyến', () => {
  it('serves every page of prompt 11.1', () => {
    const served = routes[0]?.children.map((route) => route.path) ?? [];
    expect(served).toEqual(expect.arrayContaining(Object.values(PATHS)));
  });

  it('answers an unknown address in Vietnamese with a way home', async () => {
    stubApi({});
    renderAt('/khong-co', routes);
    expect(
      await screen.findByRole('heading', { name: 'Không tìm thấy trang' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về trang tra cứu' })).toHaveAttribute('href', '/');
  });
});
