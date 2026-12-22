import type { DB } from '@land/db';
import type { DealState, RoleCode } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { ExpressionBuilder, Insertable } from 'kysely';
import type { Principal } from '../../core/request.js';
import { DATABASE, type Database } from '../../core/tokens.js';

const LOCKED_STATES = [
  'DEPOSITED',
  'FUNDED',
  'NOTARIZED',
  'TAX_NOTICED',
  'TAX_PAID',
  'REGISTERING',
  'DISPUTED',
] as const;
const NO_PARTY = '00000000-0000-0000-0000-000000000000';

/** The stage each office works on; an office also keeps seeing deals it has acted on. */
const QUEUE: Partial<Record<RoleCode, readonly DealState[]>> = {
  NOTARY: ['FUNDED', 'NOTARIZED', 'TAX_NOTICED', 'TAX_PAID'],
  TAX_OFFICER: ['NOTARIZED', 'TAX_NOTICED'],
  LAND_OFFICER: ['TAX_PAID', 'REGISTERING'],
  LAND_APPROVER: ['REGISTERING'],
  ARBITER: ['DISPUTED'],
};

@Injectable()
export class DealsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Parties of the deal and the officers handling it (prompt 9.2); everyone else sees nothing. */
  private visible(principal: Principal) {
    return (eb: ExpressionBuilder<DB, 'deals'>) => {
      const org = (role: RoleCode) => principal.roles.get(role) ?? NO_PARTY;
      const queues = [...principal.roles.keys()].flatMap((role) => {
        const states = QUEUE[role];
        return states ? [eb('deals.state', 'in', states)] : [];
      });
      return eb.or([
        eb.exists(
          eb
            .selectFrom('deal_parties')
            .select('deal_id')
            .whereRef('deal_parties.deal_id', '=', 'deals.id')
            .where('deal_parties.party_id', '=', principal.partyId ?? NO_PARTY),
        ),
        ...queues,
        eb.exists(
          eb
            .selectFrom('notarizations')
            .select('deal_id')
            .whereRef('notarizations.deal_id', '=', 'deals.id')
            .where('notarizations.notary_org_id', '=', org('NOTARY')),
        ),
        eb.exists(
          eb
            .selectFrom('tax_notices')
            .select('deal_id')
            .whereRef('tax_notices.deal_id', '=', 'deals.id')
            .where('tax_notices.tax_org_id', '=', org('TAX_OFFICER')),
        ),
        eb.exists(
          eb
            .selectFrom('registrations')
            .select('deal_id')
            .whereRef('registrations.deal_id', '=', 'deals.id')
            .where('registrations.land_office_id', 'in', [
              org('LAND_OFFICER'),
              org('LAND_APPROVER'),
            ]),
        ),
        eb.exists(
          eb
            .selectFrom('bank_locks')
            .select('deal_id')
            .whereRef('bank_locks.deal_id', '=', 'deals.id')
            .where('bank_locks.bank_org_id', '=', org('BANK_OPS')),
        ),
        eb.exists(
          eb
            .selectFrom('restrictions')
            .select('parcel_id')
            .whereRef('restrictions.parcel_id', '=', 'deals.parcel_id')
            .where('restrictions.kind', '=', 'MORTGAGE')
            .where('restrictions.lifted_at', 'is', null)
            .where('restrictions.mortgagee_org_id', '=', org('BANK_OPS')),
        ),
        eb('deals.lender_org_id', '=', org('BANK_OPS')),
      ]);
    };
  }

  list(principal: Principal, after: string | undefined, limit: number) {
    return this.db
      .selectFrom('deals')
      .innerJoin('parcels', 'parcels.id', 'deals.parcel_id')
      .select([
        'deals.id',
        'deals.state',
        'deals.price',
        'deals.created_at',
        'deals.fund_by',
        'deals.notarize_by',
        'parcels.land_code',
      ])
      .where(this.visible(principal))
      .$if(after !== undefined, (query) => query.where('deals.id', '<', after ?? ''))
      .orderBy('deals.id', 'desc')
      .limit(limit + 1)
      .execute();
  }

  visibleDeal(principal: Principal, id: string) {
    return this.db
      .selectFrom('deals')
      .selectAll()
      .where('deals.id', '=', id)
      .where(this.visible(principal))
      .executeTakeFirst();
  }

  parties(dealId: string) {
    return this.db
      .selectFrom('deal_parties')
      .innerJoin('parties', 'parties.id', 'deal_parties.party_id')
      .select([
        'deal_parties.party_id',
        'deal_parties.role',
        'deal_parties.must_consent',
        'deal_parties.consented_at',
        'parties.full_name_enc',
        'parties.user_id',
        'parties.identity_ref',
      ])
      .where('deal_parties.deal_id', '=', dealId)
      .execute();
  }

  parcel(id: string) {
    return this.db
      .selectFrom('parcels')
      .select(['id', 'land_code', 'area_m2', 'land_use_code', 'term_end', 'token_id', 'status'])
      .where('id', '=', id)
      .executeTakeFirst();
  }

  currentHolders(parcelId: string) {
    return this.db
      .selectFrom('holdings')
      .innerJoin('parties', 'parties.id', 'holdings.party_id')
      .select(['holdings.party_id', 'holdings.is_representative', 'parties.full_name_enc'])
      .where('holdings.parcel_id', '=', parcelId)
      .where('holdings.valid_to', 'is', null)
      .execute();
  }

  openRestrictions(parcelId: string) {
    return this.db
      .selectFrom('restrictions')
      .select(['kind', 'is_blocking', 'mortgagee_org_id', 'secured_amount'])
      .where('parcel_id', '=', parcelId)
      .where('lifted_at', 'is', null)
      .execute();
  }

  lockedDealOn(parcelId: string) {
    return this.db
      .selectFrom('deals')
      .select('id')
      .where('parcel_id', '=', parcelId)
      .where('state', 'in', LOCKED_STATES)
      .executeTakeFirst();
  }

  partyByWallet(address: string) {
    return this.db
      .selectFrom('wallets')
      .select('party_id')
      .where('address', '=', address)
      .where('is_current', '=', true)
      .where('party_id', 'is not', null)
      .executeTakeFirst();
  }

  /** The draft and its parties together; the indexer matches it later by terms hash and price. */
  createDraft(
    deal: Insertable<DB['deals']>,
    parties: Omit<Insertable<DB['deal_parties']>, 'deal_id'>[],
  ) {
    return this.db.transaction().execute(async (trx) => {
      const { id } = await trx
        .insertInto('deals')
        .values(deal)
        .returning('id')
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('deal_parties')
        .values(parties.map((party) => ({ ...party, deal_id: id })))
        .execute();
      return id;
    });
  }

  locks(dealId: string) {
    return this.db
      .selectFrom('bank_locks')
      .select(['id', 'purpose', 'amount', 'status', 'party_id', 'bank_org_id'])
      .where('deal_id', '=', dealId)
      .execute();
  }

  payouts(dealId: string) {
    return this.db
      .selectFrom('payouts')
      .select(['beneficiary', 'amount', 'status'])
      .where('deal_id', '=', dealId)
      .execute();
  }

  taxNotices(dealId: string) {
    return this.db
      .selectFrom('tax_notices')
      .select([
        'id',
        'obligation',
        'payer_role',
        'amount',
        'estimate',
        'exemption_reason',
        'due_date',
        'paid_at',
        'notice_no',
        'document_id',
      ])
      .where('deal_id', '=', dealId)
      .execute();
  }

  notarizations(dealId: string) {
    return this.db
      .selectFrom('notarizations')
      .select(['kind', 'notarial_no', 'form', 'notarized_at', 'tx_hash', 'document_id'])
      .where('deal_id', '=', dealId)
      .execute();
  }

  registration(dealId: string) {
    return this.db
      .selectFrom('registrations')
      .select([
        'id',
        'dossier_no',
        'result',
        'submitted_at',
        'officer_id',
        'cadastral_entry_no',
        'reject_reason',
      ])
      .where('deal_id', '=', dealId)
      .executeTakeFirst();
  }

  disputes(dealId: string) {
    return this.db
      .selectFrom('disputes')
      .select(['id', 'opened_at', 'outcome', 'closed_at', 'claim_doc'])
      .where('deal_id', '=', dealId)
      .execute();
  }

  transitions(dealId: string) {
    return this.db
      .selectFrom('deal_transitions')
      .select(['from_state', 'to_state', 'at', 'tx_hash'])
      .where('deal_id', '=', dealId)
      .orderBy('id')
      .execute();
  }
}
