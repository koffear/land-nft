import { DomainError } from '@land/domain';

/** Opaque cursor: the sort key of the last row returned, so pages stay stable while rows are added. */
export function decodeCursor(cursor: string | undefined): string | undefined {
  if (cursor === undefined) return undefined;
  const key = Buffer.from(cursor, 'base64url').toString('utf8');
  if (key.length === 0) throw new DomainError('INVALID_INPUT', 'Con trỏ phân trang không hợp lệ');
  return key;
}

/** Callers fetch limit + 1 rows: the extra one only says whether a next page exists. */
export function page<T>(
  rows: T[],
  limit: number,
  keyOf: (row: T) => string,
): { items: T[]; nextCursor: string | null } {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > limit && last ? Buffer.from(keyOf(last), 'utf8').toString('base64url') : null,
  };
}
