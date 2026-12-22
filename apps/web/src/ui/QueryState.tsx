import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { explain } from '../copy/problems.js';
import { Alert } from './Alert.js';
import { Button } from './Button.js';

interface QueryStateProps<T> {
  query: UseQueryResult<T>;
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  children: (data: T) => ReactNode;
}

/** The four states every data page must show: loading, empty, error with a way out, data (prompt 11.2). */
export function QueryState<T>({ query, isEmpty, empty, children }: QueryStateProps<T>) {
  if (query.isPending) {
    return (
      <p role="status" className="animate-pulse py-6 text-ink-muted">
        Đang tải dữ liệu…
      </p>
    );
  }
  if (query.isError)
    return <ErrorWithRetry error={query.error} retry={() => void query.refetch()} />;
  if (isEmpty?.(query.data))
    return <div className="py-6 text-ink-muted">{empty ?? 'Chưa có dữ liệu.'}</div>;
  return <>{children(query.data)}</>;
}

export function ErrorWithRetry({ error, retry }: { error: unknown; retry?: () => void }) {
  const { message, action } = explain(error);
  return (
    <Alert tone="danger" title={message}>
      <p>{action}</p>
      {retry && (
        <Button variant="secondary" className="mt-3" onClick={retry}>
          Thử lại
        </Button>
      )}
    </Alert>
  );
}
