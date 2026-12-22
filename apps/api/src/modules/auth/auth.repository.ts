import { newIdentityId } from '@land/chain';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../core/tokens.js';
import type { VerifiedPerson } from '../../gateways/ports.js';

@Injectable()
export class AuthRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** The person behind a VNeID login, created on first login; each login is a verification record. */
  async upsertCitizen(
    person: VerifiedPerson,
    sealed: { fullName: Buffer; idNumber: Buffer; dob: Buffer; address: Buffer; idHmac: Buffer },
  ) {
    return this.db.transaction().execute(async (trx) => {
      let party = await trx
        .selectFrom('parties')
        .select(['id', 'user_id'])
        .where('id_number_hmac', '=', sealed.idHmac)
        .executeTakeFirst();
      let userId = party?.user_id ?? null;
      if (!userId) {
        const user = await trx
          .insertInto('users')
          .values({ display_name: person.fullName, status: 'ACTIVE' })
          .returning('id')
          .executeTakeFirstOrThrow();
        userId = user.id;
      }
      party ??= await trx
        .insertInto('parties')
        .values({
          user_id: userId,
          kind: 'CITIZEN',
          identity_ref: Buffer.from(newIdentityId().slice(2), 'hex'),
          full_name_enc: sealed.fullName,
          id_number_enc: sealed.idNumber,
          id_number_hmac: sealed.idHmac,
          dob_enc: sealed.dob,
          address_enc: sealed.address,
          can_receive_land: true,
        })
        .returning(['id', 'user_id'])
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('identity_verifications')
        .values({
          party_id: party.id,
          method: 'VNEID',
          assurance_level: person.assuranceLevel,
          provider_txn_id: person.providerTxnId,
          result: 'APPROVED',
          verified_at: new Date(person.verifiedAt),
        })
        .execute();
      return userId;
    });
  }

  async me(userId: string) {
    const user = await this.db
      .selectFrom('users')
      .leftJoin('parties', 'parties.user_id', 'users.id')
      .select([
        'users.id',
        'users.display_name',
        'parties.id as partyId',
        'parties.kind',
        'parties.can_receive_land',
        'parties.verified_until',
      ])
      .where('users.id', '=', userId)
      .executeTakeFirstOrThrow();
    const wallets = await this.db
      .selectFrom('wallets')
      .leftJoin('organizations', 'organizations.id', 'wallets.organization_id')
      .select([
        'wallets.address',
        'wallets.party_id',
        'wallets.organization_id',
        'organizations.name as organizationName',
        'wallets.bind_tx',
      ])
      .where('wallets.is_current', '=', true)
      .where((eb) =>
        eb.or([
          eb('wallets.staff_user_id', '=', userId),
          ...(user.partyId ? [eb('wallets.party_id', '=', user.partyId)] : []),
        ]),
      )
      .execute();
    return { user, wallets };
  }

  organizationNames(ids: readonly string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db
      .selectFrom('organizations')
      .select(['id', 'name'])
      .where('id', 'in', ids)
      .execute();
  }

  walletOwner(address: string) {
    return this.db
      .selectFrom('wallets')
      .select(['id', 'party_id', 'staff_user_id', 'organization_id'])
      .where('address', '=', address)
      .executeTakeFirst();
  }

  currentPartyWallet(partyId: string) {
    return this.db
      .selectFrom('wallets')
      .select('address')
      .where('party_id', '=', partyId)
      .where('is_current', '=', true)
      .executeTakeFirst();
  }

  currentStaffWallet(userId: string, organizationId: string) {
    return this.db
      .selectFrom('wallets')
      .select('address')
      .where('staff_user_id', '=', userId)
      .where('organization_id', '=', organizationId)
      .where('is_current', '=', true)
      .executeTakeFirst();
  }

  async bindWallet(values: {
    address: string;
    partyId?: string;
    organizationId?: string;
    staffUserId?: string;
  }) {
    await this.db
      .insertInto('wallets')
      .values({
        address: values.address,
        party_id: values.partyId ?? null,
        organization_id: values.organizationId ?? null,
        staff_user_id: values.staffUserId ?? null,
        custody: values.staffUserId ? 'HSM' : 'SELF',
      })
      .execute();
  }
}
