import { type UseQueryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ApiRoute, type CallOptions, type ResponseOf, api } from './client.js';

const queryKey = <R extends ApiRoute>(route: R, options?: CallOptions<R>) =>
  [route, options ?? {}] as const;

export function useApiQuery<R extends ApiRoute>(
  route: R,
  options?: CallOptions<R>,
  extra?: Pick<UseQueryOptions<ResponseOf<R>>, 'enabled' | 'refetchInterval' | 'retry'>,
) {
  return useQuery({
    queryKey: queryKey(route, options),
    queryFn: () => api(route, options),
    ...extra,
  });
}

/** A write; on success every cached read is refreshed, since one action can change several pages. */
export function useApiMutation<R extends ApiRoute>(route: R) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (options: CallOptions<R>) => api(route, options),
    onSuccess: () => client.invalidateQueries(),
  });
}
