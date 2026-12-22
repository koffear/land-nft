import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, type RouteObject, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { WagmiProvider } from 'wagmi';
import type { Me } from '../src/api/responses.js';
import { NoticeProvider } from '../src/ui/Notice.js';
import { wagmiConfig } from '../src/wallet/wagmi.js';
import { WalletProvider } from '../src/wallet/WalletProvider.js';

/** Canned API answers keyed 'METHOD /path' with the real path; anything else is a 404 problem. */
export type Replies = Record<string, unknown>;

export function stubApi(replies: Replies) {
  const fetchMock = vi.fn((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const key = `${init?.method ?? 'GET'} ${url.pathname}`;
    const json = (status: number, body: unknown) =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        }),
      );
    if (key in replies) return json(200, replies[key]);
    if (key === 'GET /me') return json(401, { code: 'AUTH_REQUIRED', title: 'Cần đăng nhập' });
    return json(404, { code: 'NOT_FOUND', title: `Không có ${key}` });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export const person = (overrides: Partial<Me> = {}): Me => ({
  userId: '00000000-0000-4000-8000-000000000001',
  displayName: 'Nguyễn Văn Mua',
  roles: [],
  party: {
    id: '00000000-0000-4000-8000-0000000000aa',
    kind: 'INDIVIDUAL',
    canReceiveLand: true,
    verifiedUntil: null,
  },
  wallets: [],
  ...overrides,
});

export function renderAt(path: string, routes: RouteObject[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return render(
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={client}>
        <WalletProvider>
          <NoticeProvider>
            <RouterProvider router={router} />
          </NoticeProvider>
        </WalletProvider>
      </QueryClientProvider>
    </WagmiProvider>,
  );
}
