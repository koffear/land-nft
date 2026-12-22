import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { decodeCursor, page } from '../../core/pagination.js';
import type { Principal } from '../../core/request.js';
import { NotificationsRepository } from './notifications.repository.js';

@Injectable()
export class NotificationsService {
  constructor(
    @Inject(NotificationsRepository) private readonly repository: NotificationsRepository,
  ) {}

  async list(principal: Principal, query: { cursor?: string | undefined; limit: number }) {
    const before = decodeCursor(query.cursor);
    if (before !== undefined && Number.isNaN(Date.parse(before)))
      throw new DomainError('INVALID_INPUT', 'Con trỏ phân trang không hợp lệ');
    const rows = await this.repository.list(
      principal.userId,
      before === undefined ? undefined : new Date(before),
      query.limit,
    );
    const { items, nextCursor } = page(rows, query.limit, (row) => row.created_at.toISOString());
    return {
      items: items.map((row) => ({
        id: row.id,
        template: row.template,
        payload: row.payload,
        createdAt: row.created_at.toISOString(),
        readAt: row.read_at?.toISOString() ?? null,
      })),
      nextCursor,
    };
  }

  async markRead(principal: Principal, id: string): Promise<void> {
    if (!(await this.repository.markRead(principal.userId, id)))
      throw new DomainError('NOT_FOUND', 'Không có thông báo này');
  }
}
