import { randomBytes } from 'node:crypto';
import { DomainError, type RoleCode } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { Address, Hex } from 'viem';
import { AuditService } from '../../core/audit.service.js';
import type { ApiEnv } from '../../core/env.js';
import type { Principal } from '../../core/request.js';
import { SessionService } from '../../core/session.service.js';
import { SiweService } from '../../core/siwe.service.js';
import { ENV } from '../../core/tokens.js';
import { VaultService } from '../../core/vault.service.js';
import { IDENTITY_PROVIDER, type IdentityProvider } from '../../gateways/ports.js';
import { AuthRepository } from './auth.repository.js';

const STATE_BYTES = 24;

/** Only paths inside the web app: anything else would make the login an open redirect. */
export function safeReturnPath(value: string | undefined): string {
  return value && /^\/(?!\/)[\w\-./?=&%]*$/.test(value) ? value : '/';
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(AuthRepository) private readonly repository: AuthRepository,
    @Inject(IDENTITY_PROVIDER) private readonly identity: IdentityProvider,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(VaultService) private readonly vault: VaultService,
    @Inject(SiweService) private readonly siwe: SiweService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ENV) private readonly env: ApiEnv,
  ) {}

  get callbackUrl(): string {
    return new URL('/auth/vneid/callback', this.env.API_PUBLIC_URL).toString();
  }

  start(): { state: string; url: string } {
    const state = randomBytes(STATE_BYTES).toString('base64url');
    return { state, url: this.identity.authorizeUrl(this.callbackUrl, state) };
  }

  async finish(code: string) {
    const person = await this.identity.exchange(code);
    const userId = await this.repository.upsertCitizen(person, {
      fullName: this.vault.sealText(person.fullName),
      idNumber: this.vault.sealText(person.idNumber),
      dob: this.vault.sealText(person.dateOfBirth),
      address: this.vault.sealText(person.address),
      idHmac: this.vault.fingerprint(person.idNumber),
    });
    return this.sessions.open(userId);
  }

  async me(principal: Principal, ip: string | undefined) {
    const { user, wallets } = await this.repository.me(principal.userId);
    await this.audit.readPersonalData(
      principal,
      'users',
      principal.userId,
      'Người dùng xem tài khoản của chính mình',
      ip,
    );
    const organizations = new Map(
      (await this.repository.organizationNames([...principal.roles.values()])).map((org) => [
        org.id,
        org.name,
      ]),
    );
    return {
      userId: user.id,
      displayName: user.display_name,
      roles: [...principal.roles].map(([role, organizationId]) => ({
        role,
        organizationId,
        organizationName: organizations.get(organizationId) ?? '',
      })),
      party: user.partyId
        ? {
            id: user.partyId,
            kind: user.kind,
            canReceiveLand: user.can_receive_land,
            verifiedUntil: user.verified_until?.toISOString() ?? null,
          }
        : null,
      wallets: wallets.map((wallet) => ({
        address: wallet.address,
        purpose: wallet.party_id ? ('PERSONAL' as const) : ('STAFF' as const),
        organizationName: wallet.organizationName,
        onChain: wallet.bind_tx !== null,
      })),
    };
  }

  nonce(address: Address): Promise<string> {
    return this.siwe.issue(address);
  }

  /** Binds a proven wallet: a citizen gets one personal wallet; an officer one per organization. */
  async verifyWallet(
    principal: Principal,
    body: {
      message: string;
      signature: Hex;
      purpose: 'PERSONAL' | 'STAFF';
      role?: RoleCode | undefined;
    },
  ) {
    const address = await this.siwe.verify(body.message, body.signature);
    const lower = address.toLowerCase();
    const owner = await this.repository.walletOwner(lower);
    if (body.purpose === 'PERSONAL') {
      if (!principal.partyId)
        throw new DomainError('FORBIDDEN', 'Tài khoản này không phải người dân đã định danh');
      if (owner?.party_id === principal.partyId) return { address };
      if (owner) throw new DomainError('CONFLICT', 'Ví này đã gắn với tài khoản khác');
      if (await this.repository.currentPartyWallet(principal.partyId)) {
        throw new DomainError(
          'WALLET_MISMATCH',
          'Bạn đã có ví; mất ví thì dùng chức năng khôi phục',
        );
      }
      await this.repository.bindWallet({ address: lower, partyId: principal.partyId });
      return { address };
    }
    const organizationId = body.role ? principal.roles.get(body.role) : undefined;
    if (!body.role || !organizationId)
      throw new DomainError('FORBIDDEN', 'Bạn không giữ vai trò này');
    if (owner?.staff_user_id === principal.userId && owner.organization_id === organizationId)
      return { address };
    if (owner) throw new DomainError('CONFLICT', 'Ví này đã gắn với tài khoản khác');
    if (await this.repository.currentStaffWallet(principal.userId, organizationId)) {
      throw new DomainError('WALLET_MISMATCH', 'Bạn đã có ví công vụ ở tổ chức này');
    }
    await this.repository.bindWallet({
      address: lower,
      organizationId,
      staffUserId: principal.userId,
    });
    return { address };
  }

  logout(principal: Principal): Promise<void> {
    return this.sessions.close(principal.sessionId);
  }
}
