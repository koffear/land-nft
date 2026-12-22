import type { RoleCode } from '@land/domain';
import { ApiError, apiUrl } from '../api/client.js';
import { useApiQuery } from '../api/queries.js';
import type { Me } from '../api/responses.js';

export type Session =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'error'; error: unknown; retry: () => void }
  | { status: 'signed-in'; me: Me; has: (role: RoleCode) => boolean; isStaff: boolean };

export function useSession(): Session {
  const query = useApiQuery('GET /me', undefined, { retry: false });
  if (query.isPending) return { status: 'loading' };
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 401)
      return { status: 'anonymous' };
    return { status: 'error', error: query.error, retry: () => void query.refetch() };
  }
  const roles = new Set(query.data.roles.map((item) => item.role));
  return {
    status: 'signed-in',
    me: query.data,
    has: (role) => roles.has(role),
    isStaff: roles.size > 0,
  };
}

/** VNeID sign-in is a full-page redirect through the API, which comes back to `returnTo` on this site. */
export const loginUrl = (returnTo: string) => apiUrl('/auth/vneid/start', { returnTo });
