import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class AdminRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  users(after: string | undefined, limit: number) {
    return this.db
      .selectFrom('users')
      .select(['id', 'display_name', 'status', 'created_at', 'last_login_at'])
      .$if(after !== undefined, (query) => query.where('id', '>', after ?? ''))
      .orderBy('id')
      .limit(limit + 1)
      .execute();
  }

  assignments(userIds: string[]) {
    if (userIds.length === 0) return Promise.resolve([]);
    const now = new Date();
    return this.db
      .selectFrom('staff_assignments')
      .innerJoin('organizations', 'organizations.id', 'staff_assignments.organization_id')
      .select(['staff_assignments.user_id', 'staff_assignments.role_code', 'organizations.name'])
      .where('staff_assignments.user_id', 'in', userIds)
      .where((eb) =>
        eb.or([
          eb('staff_assignments.valid_to', 'is', null),
          eb('staff_assignments.valid_to', '>', now),
        ]),
      )
      .execute();
  }

  assign(values: {
    userId: string;
    organizationId: string;
    roleCode: string;
    grantedBy: string;
    validTo: Date | null;
  }) {
    return this.db
      .insertInto('staff_assignments')
      .values({
        user_id: values.userId,
        organization_id: values.organizationId,
        role_code: values.roleCode,
        granted_by: values.grantedBy,
        valid_to: values.validTo,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
  }

  organizations() {
    return this.db
      .selectFrom('organizations')
      .select(['id', 'name', 'kind'])
      .where('is_active', '=', true)
      .orderBy('name')
      .execute();
  }

  syncState() {
    return this.db
      .selectFrom('sync_state')
      .select(['contract', 'last_block', 'updated_at'])
      .execute();
  }

  async counts() {
    const unprocessed = await this.db
      .selectFrom('chain_events')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('processed_at', 'is', null)
      .executeTakeFirstOrThrow();
    const mismatches = await this.db
      .selectFrom('reconciliations')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('matched', '=', false)
      .where('resolved_at', 'is', null)
      .executeTakeFirstOrThrow();
    const outbox = await this.db
      .selectFrom('chain_outbox')
      .select(['status', (eb) => eb.fn.countAll<string>().as('count')])
      .groupBy('status')
      .execute();
    return { unprocessed: Number(unprocessed.count), mismatches: Number(mismatches.count), outbox };
  }

  auditLogs(before: string | undefined, limit: number) {
    return this.db
      .selectFrom('audit_logs')
      .select([
        'id',
        'at',
        'actor_id',
        'organization_id',
        'action',
        'entity',
        'entity_id',
        'purpose',
        'row_hash',
      ])
      .$if(before !== undefined, (query) => query.where('id', '<', before ?? '0'))
      .orderBy('id', 'desc')
      .limit(limit + 1)
      .execute();
  }

  reconciliations(before: string | undefined, limit: number) {
    return this.db
      .selectFrom('reconciliations')
      .select([
        'id',
        'scope',
        'entity_id',
        'db_value',
        'source_value',
        'matched',
        'checked_at',
        'resolved_at',
      ])
      .$if(before !== undefined, (query) => query.where('id', '<', before ?? '0'))
      .orderBy('id', 'desc')
      .limit(limit + 1)
      .execute();
  }
}
