import type { DB } from '@land/db';
import { Inject, Injectable } from '@nestjs/common';
import type { Insertable } from 'kysely';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class RegistrationRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  byDeal(dealId: string) {
    return this.db
      .selectFrom('registrations')
      .innerJoin('certificates', 'certificates.id', 'registrations.new_certificate_id')
      .select(['registrations.id', 'registrations.officer_id', 'certificates.cert_hash'])
      .where('registrations.deal_id', '=', dealId)
      .executeTakeFirst();
  }

  byId(id: string) {
    return this.db
      .selectFrom('registrations')
      .innerJoin('deals', 'deals.id', 'registrations.deal_id')
      .innerJoin('parcels', 'parcels.id', 'deals.parcel_id')
      .select([
        'registrations.id',
        'registrations.deal_id',
        'registrations.dossier_no',
        'registrations.officer_id',
        'registrations.result',
        'registrations.registry_ref',
        'deals.state',
        'deals.onchain_deal_id',
        'parcels.land_code',
      ])
      .where('registrations.id', '=', id)
      .executeTakeFirst();
  }

  parcel(id: string) {
    return this.db
      .selectFrom('parcels')
      .select(['id', 'land_code', 'area_m2', 'land_use_code', 'term_end', 'record_salt'])
      .where('id', '=', id)
      .executeTakeFirst();
  }

  buyers(dealId: string) {
    return this.db
      .selectFrom('deal_parties')
      .innerJoin('parties', 'parties.id', 'deal_parties.party_id')
      .select(['parties.id', 'parties.identity_ref', 'parties.id_number_enc', 'deal_parties.role'])
      .where('deal_parties.deal_id', '=', dealId)
      .where('deal_parties.role', 'in', ['BUYER', 'CO_BUYER'])
      .orderBy('deal_parties.role')
      .execute();
  }

  /** The new certificate waits as not current; the indexer promotes it when RecordUpdated arrives. */
  submit(
    certificate: Insertable<DB['certificates']>,
    registration: Omit<Insertable<DB['registrations']>, 'new_certificate_id'>,
  ) {
    return this.db.transaction().execute(async (trx) => {
      const { id } = await trx
        .insertInto('certificates')
        .values(certificate)
        .returning('id')
        .executeTakeFirstOrThrow();
      return trx
        .insertInto('registrations')
        .values({ ...registration, new_certificate_id: id })
        .returning('id')
        .executeTakeFirstOrThrow();
    });
  }

  async markRegistered(
    id: string,
    values: { approverId: string; entryNo: string; registeredAt: Date; ref: Buffer; salt: Buffer },
  ): Promise<void> {
    await this.db
      .updateTable('registrations')
      .set({
        result: 'REGISTERED',
        approver_id: values.approverId,
        cadastral_entry_no: values.entryNo,
        registered_at: values.registeredAt,
        registry_ref: values.ref,
        registry_ref_salt: values.salt,
      })
      .where('id', '=', id)
      .where('result', '=', 'PROCESSING')
      .execute();
  }

  async markRejected(
    id: string,
    values: { approverId: string; reason: string; documentId: string },
  ): Promise<void> {
    await this.db
      .updateTable('registrations')
      .set({
        result: 'REJECTED',
        approver_id: values.approverId,
        reject_reason: values.reason,
        reject_doc: values.documentId,
      })
      .where('id', '=', id)
      .execute();
  }
}
