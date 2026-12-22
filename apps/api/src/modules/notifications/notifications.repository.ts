import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class NotificationsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  list(userId: string, before: Date | undefined, limit: number) {
    return this.db
      .selectFrom('notifications')
      .select(['id', 'template', 'payload', 'created_at', 'read_at'])
      .where('user_id', '=', userId)
      .$if(before !== undefined, (query) => query.where('created_at', '<', before ?? new Date()))
      .orderBy('created_at', 'desc')
      .limit(limit + 1)
      .execute();
  }

  async markRead(userId: string, id: string): Promise<boolean> {
    const result = await this.db
      .updateTable('notifications')
      .set({ read_at: new Date() })
      .where('id', '=', id)
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }
}
