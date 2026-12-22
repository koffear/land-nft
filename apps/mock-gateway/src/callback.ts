import { signGatewayRequest } from '@land/chain';
import { sleep } from './faults.js';

const CALLBACK_ATTEMPTS = 5;
const CALLBACK_BACKOFF_MS = 500;

export type Callback = (
  path: '/internal/bank/events' | '/internal/tax/events',
  payload: unknown,
) => Promise<void>;

/** Signed POST to the API; retried because the API may restart. The API must treat repeats as one. */
export function createCallback(
  baseUrl: string,
  secret: string,
  log: (entry: Record<string, unknown>) => void,
): Callback {
  return async (path, payload) => {
    const body = JSON.stringify(payload);
    for (let attempt = 1; attempt <= CALLBACK_ATTEMPTS; attempt += 1) {
      try {
        const response = await fetch(new URL(path, baseUrl), {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...signGatewayRequest(secret, { method: 'POST', path, body }),
          },
          body,
        });
        if (response.ok) return;
        log({
          level: 'error',
          message: 'API từ chối callback',
          path,
          status: response.status,
          attempt,
        });
      } catch (error) {
        log({
          level: 'error',
          message: 'Không gọi được API',
          path,
          attempt,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      await sleep(CALLBACK_BACKOFF_MS * attempt);
    }
    throw new Error(`Callback ${path} thất bại sau ${CALLBACK_ATTEMPTS} lần`);
  };
}
