import { createHash, randomBytes } from 'node:crypto';
import { DomainError, type RoleCode, ROLE_CODES } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { Principal } from './request.js';
import { DATABASE, type Database } from './tokens.js';

export const SESSION_COOKIE = 'land_session';
export const CSRF_COOKIE = 'land_csrf';
export const CSRF_HEADER = 'x-csrf-token';
/** Short sessions (prompt 9.2): a working day. */
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const TOKEN_BYTES = 32;

const hashToken = (token: string) => createHash('sha256').update(token).digest();

@Injectable()
export class SessionService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async open(userId: string): Promise<{ token: string; csrf: string; expiresAt: Date }> {
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await this.db
      .insertInto('sessions')
      .values({ user_id: userId, token_hash: hashToken(token), expires_at: expiresAt })
      .execute();
    await this.db
      .updateTable('users')
      .set({ last_login_at: new Date() })
      .where('id', '=', userId)
      .execute();
    return { token, csrf: randomBytes(TOKEN_BYTES).toString('base64url'), expiresAt };
  }

  async close(sessionId: string): Promise<void> {
    await this.db
      .updateTable('sessions')
      .set({ revoked_at: new Date() })
      .where('id', '=', sessionId)
      .execute();
  }

  /** The session and the staff roles in force right now; a suspended user has no session. */
  async principal(token: string): Promise<Principal | undefined> {
    const session = await this.db
      .selectFrom('sessions')
      .innerJoin('users', 'users.id', 'sessions.user_id')
      .leftJoin('parties', 'parties.user_id', 'users.id')
      .select([
        'sessions.id as sessionId',
        'users.id as userId',
        'users.status',
        'parties.id as partyId',
      ])
      .where('sessions.token_hash', '=', hashToken(token))
      .where('sessions.revoked_at', 'is', null)
      .where('sessions.expires_at', '>', new Date())
      .executeTakeFirst();
    if (!session || session.status === 'SUSPENDED' || session.status === 'CLOSED') return undefined;
    const now = new Date();
    const assignments = await this.db
      .selectFrom('staff_assignments')
      .select(['role_code', 'organization_id'])
      .where('user_id', '=', session.userId)
      .where('valid_from', '<=', now)
      .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>', now)]))
      .execute();
    const roles = new Map<RoleCode, string>();
    for (const { role_code: code, organization_id: org } of assignments) {
      const role = ROLE_CODES.find((known) => known === code);
      if (role) roles.set(role, org);
    }
    return {
      userId: session.userId,
      sessionId: session.sessionId,
      partyId: session.partyId,
      roles,
    };
  }

  static requirePrincipal(principal: Principal | undefined): Principal {
    if (!principal) throw new DomainError('UNAUTHENTICATED', 'Cần đăng nhập');
    return principal;
  }
}
