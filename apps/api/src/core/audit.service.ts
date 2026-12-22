import { Inject, Injectable } from '@nestjs/common';
import type { Json } from '@land/db';
import type { Principal } from './request.js';
import { DATABASE, type Database } from './tokens.js';

/** Rule 10: every read of personal data leaves an audit row with its purpose. */
@Injectable()
export class AuditService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async record(entry: {
    actor: Principal | undefined;
    action: string;
    entity: string;
    entityId: string;
    purpose: string;
    ip?: string | undefined;
    detail?: Json;
  }): Promise<void> {
    const organizationId = entry.actor ? ([...entry.actor.roles.values()][0] ?? null) : null;
    await this.db
      .insertInto('audit_logs')
      .values({
        actor_id: entry.actor?.userId ?? null,
        organization_id: organizationId,
        action: entry.action,
        entity: entry.entity,
        entity_id: entry.entityId,
        purpose: entry.purpose,
        ip: entry.ip ?? null,
        detail: entry.detail ?? null,
      })
      .execute();
  }

  readPersonalData(
    actor: Principal | undefined,
    entity: string,
    entityId: string,
    purpose: string,
    ip?: string,
  ) {
    return this.record({ actor, action: 'PERSONAL_DATA_READ', entity, entityId, purpose, ip });
  }
}
