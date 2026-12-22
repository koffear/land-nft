import { DomainError, type RoleCode } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { type Address, getAddress } from 'viem';
import type { Principal } from './request.js';
import { DATABASE, type Database } from './tokens.js';

/** Which wallet signs for a person or an officer; checked before any transaction is prepared. */
@Injectable()
export class WalletDirectory {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async ofParty(partyId: string): Promise<Address | undefined> {
    const row = await this.db
      .selectFrom('wallets')
      .select('address')
      .where('party_id', '=', partyId)
      .where('is_current', '=', true)
      .executeTakeFirst();
    return row ? getAddress(row.address.trim()) : undefined;
  }

  async citizen(principal: Principal): Promise<Address> {
    const wallet = principal.partyId ? await this.ofParty(principal.partyId) : undefined;
    if (!wallet) throw new DomainError('WALLET_NOT_BOUND', 'Bạn chưa gắn ví');
    return wallet;
  }

  /** The officer's wallet in the organization where they hold `role`. */
  async staff(
    principal: Principal,
    role: RoleCode,
  ): Promise<{ wallet: Address; organizationId: string }> {
    const organizationId = principal.roles.get(role);
    if (!organizationId) throw new DomainError('FORBIDDEN', 'Không có quyền thực hiện việc này');
    const row = await this.db
      .selectFrom('wallets')
      .select('address')
      .where('staff_user_id', '=', principal.userId)
      .where('organization_id', '=', organizationId)
      .where('is_current', '=', true)
      .executeTakeFirst();
    if (!row) throw new DomainError('WALLET_NOT_BOUND', 'Cán bộ chưa gắn ví công vụ');
    return { wallet: getAddress(row.address.trim()), organizationId };
  }

  async ofOrganization(organizationId: string): Promise<Address | undefined> {
    const row = await this.db
      .selectFrom('wallets')
      .select('address')
      .where('organization_id', '=', organizationId)
      .where('is_current', '=', true)
      .orderBy('bound_at')
      .executeTakeFirst();
    return row ? getAddress(row.address.trim()) : undefined;
  }
}
