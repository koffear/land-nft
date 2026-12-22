import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { WagmiProvider } from 'wagmi';
import { ApiError } from './api/client.js';
import { createRouter } from './app/router.js';
import './index.css';
import { NoticeProvider } from './ui/Notice.js';
import { wagmiConfig } from './wallet/wagmi.js';
import { WalletProvider } from './wallet/WalletProvider.js';

const MAX_RETRIES = 2;

const queryClient = new QueryClient({
  defaultOptions: {
    // A 4xx answer will not change on retry; only network and server failures are retried.
    queries: {
      retry: (count, error) =>
        count < MAX_RETRIES && !(error instanceof ApiError && error.status < 500),
    },
  },
});

const root = document.getElementById('root');
if (!root) throw new Error('Thiếu phần tử #root trong index.html');

createRoot(root).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <WalletProvider>
          <NoticeProvider>
            <RouterProvider router={createRouter()} />
          </NoticeProvider>
        </WalletProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
