import type { DB } from '@land/db';
import { Inject, Injectable } from '@nestjs/common';
import type { Insertable } from 'kysely';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class ChangesRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  partiesByFingerprint(fingerprints: Buffer[]) {
    return this.db
      .selectFrom('parties')
      .select(['id', 'id_number_hmac', 'identity_ref'])
      .where('id_number_hmac', 'in', fingerprints)
      .execute();
  }

  activeParcelByCode(landCode: string) {
    return this.db
      .selectFrom('parcels')
      .select('id')
      .where('land_code', '=', landCode)
      .where('status', '=', 'ACTIVE')
      .executeTakeFirst();
  }

  /** The parcel, its certificate and the change request are one unit: all or nothing. */
  createMint(
    parcel: Insertable<DB['parcels']>,
    certificate: Omit<Insertable<DB['certificates']>, 'parcel_id'>,
    change: Omit<Insertable<DB['change_requests']>, 'parcel_id'>,
  ) {
    return this.db.transaction().execute(async (trx) => {
      const { id } = await trx
        .insertInto('parcels')
        .values(parcel)
        .returning('id')
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('certificates')
        .values({ ...certificate, parcel_id: id })
        .execute();
      return trx
        .insertInto('change_requests')
        .values({ ...change, parcel_id: id })
        .returning('id')
        .executeTakeFirstOrThrow();
    });
  }

  create(change: Insertable<DB['change_requests']>) {
    return this.db
      .insertInto('change_requests')
      .values(change)
      .returning('id')
      .executeTakeFirstOrThrow();
  }

  list(status: string | undefined) {
    return this.db
      .selectFrom('change_requests')
      .leftJoin('parcels', 'parcels.id', 'change_requests.parcel_id')
      .select([
        'change_requests.id',
        'change_requests.kind',
        'change_requests.status',
        'change_requests.proposer_id',
        'change_requests.approver_id',
        'change_requests.onchain_proposal_id',
        'change_requests.created_at',
        'parcels.land_code',
      ])
      .$if(status !== undefined, (query) =>
        query.where('change_requests.status', '=', status === 'SUBMITTED' ? 'SUBMITTED' : 'DRAFT'),
      )
      .orderBy('change_requests.created_at', 'desc')
      .limit(200)
      .execute();
  }

  byId(id: string) {
    return this.db
      .selectFrom('change_requests')
      .innerJoin('documents', 'documents.id', 'change_requests.legal_basis_doc')
      .leftJoin('parcels', 'parcels.id', 'change_requests.parcel_id')
      .select([
        'change_requests.id',
        'change_requests.kind',
        'change_requests.status',
        'change_requests.payload',
        'change_requests.proposer_id',
        'change_requests.to_party_id',
        'change_requests.onchain_proposal_id',
        'documents.content_hash as basisHash',
        'parcels.id as parcelId',
        'parcels.land_code',
        'parcels.area_m2',
        'parcels.land_use_code',
        'parcels.term_end',
        'parcels.token_id',
        'parcels.record_salt',
      ])
      .where('change_requests.id', '=', id)
      .executeTakeFirst();
  }

  currentCertHash(parcelId: string) {
    return this.db
      .selectFrom('certificates')
      .select('cert_hash')
      .where('parcel_id', '=', parcelId)
      .where('is_current', '=', true)
      .executeTakeFirst();
  }

  identityRefs(partyIds: string[]) {
    if (partyIds.length === 0) return Promise.resolve([]);
    return this.db
      .selectFrom('parties')
      .select(['id', 'identity_ref'])
      .where('id', 'in', partyIds)
      .execute();
  }

  currentHolders(parcelId: string) {
    return this.db
      .selectFrom('holdings')
      .select(['party_id', 'is_representative'])
      .where('parcel_id', '=', parcelId)
      .where('valid_to', 'is', null)
      .execute();
  }

  async markSubmitted(id: string): Promise<void> {
    await this.db
      .updateTable('change_requests')
      .set({ status: 'SUBMITTED' })
      .where('id', '=', id)
      .where('status', 'in', ['DRAFT', 'SUBMITTED'])
      .execute();
  }
}
