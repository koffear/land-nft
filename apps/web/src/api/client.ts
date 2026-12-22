import { z } from 'zod';
import { env } from '../env.js';
import type { ApiResponses } from './responses.js';
import type { ApiRoutes } from './routes.generated.js';

export type ApiRoute = keyof ApiRoutes;
export type ResponseOf<R extends ApiRoute> = R extends keyof ApiResponses
  ? ApiResponses[R]
  : unknown;

export interface CallOptions<R extends ApiRoute> {
  params?: ApiRoutes[R]['params'];
  query?: ApiRoutes[R]['query'];
  body?: ApiRoutes[R]['body'];
}

/** A failed call, with the stable `code` of the API's RFC 9457 problem (or NETWORK when nothing answered). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    title: string,
    readonly detail: Readonly<Record<string, string>>,
    options?: ErrorOptions,
  ) {
    super(title, options);
  }
}

const problemSchema = z.object({
  code: z.string(),
  title: z.string(),
  detail: z.record(z.string(), z.string()).optional(),
});

// Must match the API's session cookies (apps/api/src/core/session.service.ts).
const CSRF_COOKIE = 'land_csrf';
const CSRF_HEADER = 'x-csrf-token';

function csrfToken(): string {
  const entry = document.cookie.split('; ').find((part) => part.startsWith(`${CSRF_COOKIE}=`));
  return entry ? decodeURIComponent(entry.slice(CSRF_COOKIE.length + 1)) : '';
}

export function apiUrl(path: string, query?: Record<string, string>): string {
  const url = new URL(path, env.VITE_API_URL);
  for (const [name, value] of Object.entries(query ?? {})) url.searchParams.set(name, value);
  return url.toString();
}

function resolvePath(template: string, params: object | undefined): string {
  const values = new Map(Object.entries(params ?? {}));
  return template.replace(/:(\w+)/g, (_, name: string) => {
    const value: unknown = values.get(name);
    if (typeof value !== 'string' || value === '')
      throw new TypeError(`Thiếu tham số ${name} của ${template}`);
    return encodeURIComponent(value);
  });
}

function queryOf(query: object | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(query ?? {}).flatMap(([name, value]: [string, unknown]) =>
      typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? [[name, String(value)]]
        : [],
    ),
  );
}

/**
 * Calls one route of the generated route table. Responses are typed by `ApiResponses`;
 * shortcut: response bodies are trusted, not parsed, since they come from our own API; parse them if the API is ever third-party.
 */
export async function api<R extends ApiRoute>(
  route: R,
  options: CallOptions<R> = {},
): Promise<ResponseOf<R>> {
  const [method = 'GET', template = '/'] = route.split(' ');
  const url = apiUrl(resolvePath(template, options.params), queryOf(options.query));
  const hasBody = options.body !== undefined;
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      headers: {
        ...(hasBody && { 'content-type': 'application/json' }),
        ...(method !== 'GET' && { [CSRF_HEADER]: csrfToken() }),
      },
      ...(hasBody && { body: JSON.stringify(options.body) }),
    });
  } catch (error) {
    // The browser's own text ("Failed to fetch") means nothing to a citizen; the cause stays for debugging.
    throw new ApiError(0, 'NETWORK', 'Không kết nối được với máy chủ.', {}, { cause: error });
  }
  const text = await response.text();
  const data: unknown = text === '' ? undefined : JSON.parse(text);
  if (!response.ok) {
    const problem = problemSchema.safeParse(data);
    throw problem.success
      ? new ApiError(
          response.status,
          problem.data.code,
          problem.data.title,
          problem.data.detail ?? {},
        )
      : new ApiError(response.status, 'HTTP_ERROR', `Máy chủ trả mã ${response.status}`, {});
  }
  return data as ResponseOf<R>;
}
