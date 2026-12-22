import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../core/tokens.js';

const PUBLIC_COLUMNS = [
  'land_code',
  'province_code',
  'commune_code',
  'map_sheet_no',
  'parcel_no',
  'area_m2',
  'land_use_code',
  'term_end',
  'record_hash',
  'transfer_blocked',
  'warnings',
] as const;

@Injectable()
export class ParcelsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Only the public_parcels view: no names, wallets, prices or restriction kinds (rule 6). */
  searchPublic(prefix: string | undefined, after: string | undefined, limit: number) {
    return this.db
      .selectFrom('public_parcels')
      .select(PUBLIC_COLUMNS)
      .$if(prefix !== undefined, (query) =>
        query.where('land_code', 'like', `${(prefix ?? '').replace(/[%_\\]/g, '\\$&')}%`),
      )
      .$if(after !== undefined, (query) => query.where('land_code', '>', after ?? ''))
      .orderBy('land_code')
      .limit(limit + 1)
      .execute();
  }

  publicByCode(landCode: string) {
    return this.db
      .selectFrom('public_parcels')
      .select(PUBLIC_COLUMNS)
      .where('land_code', '=', landCode)
      .executeTakeFirst();
  }

  mine(partyId: string) {
    return this.db
      .selectFrom('holdings')
      .innerJoin('parcels', 'parcels.id', 'holdings.parcel_id')
      .select([
        'parcels.id',
        'parcels.land_code',
        'parcels.area_m2',
        'parcels.land_use_code',
        'parcels.status',
        'holdings.form',
        'holdings.is_representative',
        'holdings.share',
      ])
      .where('holdings.party_id', '=', partyId)
      .where('holdings.valid_to', 'is', null)
      .orderBy('parcels.land_code')
      .execute();
  }

  idByCode(landCode: string) {
    return this.db
      .selectFrom('parcels')
      .select('id')
      .where('land_code', '=', landCode)
      .executeTakeFirst();
  }

  byId(id: string) {
    return this.db.selectFrom('parcels').selectAll().where('id', '=', id).executeTakeFirst();
  }

  currentHolders(parcelId: string) {
    return this.db
      .selectFrom('holdings')
      .innerJoin('parties', 'parties.id', 'holdings.party_id')
      .select([
        'parties.id as partyId',
        'parties.full_name_enc',
        'parties.identity_ref',
        'holdings.form',
        'holdings.share',
        'holdings.is_representative',
      ])
      .where('holdings.parcel_id', '=', parcelId)
      .where('holdings.valid_to', 'is', null)
      .orderBy('holdings.is_representative', 'desc')
      .execute();
  }

  openRestrictions(parcelId: string) {
    return this.db
      .selectFrom('restrictions')
      .leftJoin('organizations', 'organizations.id', 'restrictions.mortgagee_org_id')
      .select([
        'restrictions.id',
        'restrictions.kind',
        'restrictions.is_blocking',
        'restrictions.basis_no',
        'restrictions.imposed_at',
        'restrictions.imposed_tx',
        'restrictions.secured_amount',
        'organizations.name as mortgagee',
      ])
      .where('restrictions.parcel_id', '=', parcelId)
      .where('restrictions.lifted_at', 'is', null)
      .orderBy('restrictions.imposed_at')
      .execute();
  }

  currentCertificate(parcelId: string) {
    return this.db
      .selectFrom('certificates')
      .select(['registry_no', 'issued_on', 'cert_hash'])
      .where('parcel_id', '=', parcelId)
      .where('is_current', '=', true)
      .executeTakeFirst();
  }

  isCurrentHolder(parcelId: string, partyId: string) {
    return this.db
      .selectFrom('holdings')
      .select('id')
      .where('parcel_id', '=', parcelId)
      .where('party_id', '=', partyId)
      .where('valid_to', 'is', null)
      .executeTakeFirst();
  }
}
