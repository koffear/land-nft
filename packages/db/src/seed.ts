import { ROLES, ROLE_CODES } from '@land/domain';
import type { Kysely } from 'kysely';
import { LEGAL_RULES } from '../seeds/legal-rules.js';
import type { DB } from './database.generated.js';

/** Idempotent: roles follow @land/domain, legal rules are added once per code and period. */
export async function seedReferenceData(db: Kysely<DB>): Promise<void> {
  await db
    .insertInto('roles')
    .values(
      ROLE_CODES.map((code) => ({
        code,
        description: ROLES[code].description,
        onchain_roles: ROLES[code].onchain.map(({ contract, role }) => `${contract}.${role}`),
      })),
    )
    .onConflict((conflict) =>
      conflict.column('code').doUpdateSet((eb) => ({
        description: eb.ref('excluded.description'),
        onchain_roles: eb.ref('excluded.onchain_roles'),
      })),
    )
    .execute();
  await db
    .insertInto('legal_rules')
    .values(LEGAL_RULES.map((rule) => ({ ...rule, params: JSON.stringify(rule.params) })))
    .onConflict((conflict) => conflict.doNothing())
    .execute();
}
