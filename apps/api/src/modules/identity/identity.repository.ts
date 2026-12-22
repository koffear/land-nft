import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class IdentityRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** People with a bound wallet that is not yet registered on chain. */
  pending() {
    return this.db
      .selectFrom('parties')
      .innerJoin('wallets', (join) =>
        join.onRef('wallets.party_id', '=', 'parties.id').on('wallets.is_current', '=', true),
      )
      .select([
        'parties.id',
        'parties.kind',
        'parties.full_name_enc',
        'parties.created_at',
        'wallets.address',
      ])
      .where('wallets.bind_tx', 'is', null)
      .where('parties.erased_at', 'is', null)
      .orderBy('parties.created_at')
      .execute();
  }

  party(id: string) {
    return this.db
      .selectFrom('parties')
      .innerJoin('wallets', (join) =>
        join.onRef('wallets.party_id', '=', 'parties.id').on('wallets.is_current', '=', true),
      )
      .select([
        'parties.id',
        'parties.kind',
        'parties.identity_ref',
        'wallets.id as walletId',
        'wallets.address',
      ])
      .where('parties.id', '=', id)
      .executeTakeFirst();
  }

  latestVerification(partyId: string) {
    return this.db
      .selectFrom('identity_verifications')
      .select(['result', 'assurance_level', 'verified_at'])
      .where('party_id', '=', partyId)
      .orderBy('verified_at', 'desc')
      .executeTakeFirst();
  }

  walletExists(address: string) {
    return this.db
      .selectFrom('wallets')
      .select('id')
      .where('address', '=', address)
      .executeTakeFirst();
  }

  createRecovery(values: {
    partyId: string;
    oldWalletId: string;
    newAddress: string;
    evidenceDoc: string;
    waitUntil: Date;
  }) {
    return this.db
      .insertInto('wallet_recoveries')
      .values({
        party_id: values.partyId,
        old_wallet_id: values.oldWalletId,
        new_address: values.newAddress,
        evidence_doc: values.evidenceDoc,
        wait_until: values.waitUntil,
      })
      .returning(['id', 'status', 'wait_until'])
      .executeTakeFirstOrThrow();
  }

  /** Open requests, or one person's own when `partyId` is given. */
  recoveries(partyId: string | null) {
    return this.db
      .selectFrom('wallet_recoveries')
      .innerJoin('parties', 'parties.id', 'wallet_recoveries.party_id')
      .select([
        'wallet_recoveries.id',
        'wallet_recoveries.party_id',
        'wallet_recoveries.status',
        'wallet_recoveries.wait_until',
        'wallet_recoveries.new_address',
        'wallet_recoveries.evidence_doc',
        'wallet_recoveries.created_at',
        'parties.full_name_enc',
      ])
      .$if(partyId === null, (query) =>
        query.where('wallet_recoveries.status', 'in', ['WAITING', 'READY']),
      )
      .$if(partyId !== null, (query) =>
        query.where('wallet_recoveries.party_id', '=', partyId ?? ''),
      )
      .orderBy('wallet_recoveries.created_at', 'desc')
      .execute();
  }

  recovery(id: string) {
    return this.db
      .selectFrom('wallet_recoveries')
      .innerJoin('parties', 'parties.id', 'wallet_recoveries.party_id')
      .innerJoin('documents', 'documents.id', 'wallet_recoveries.evidence_doc')
      .select([
        'wallet_recoveries.id',
        'wallet_recoveries.party_id',
        'wallet_recoveries.status',
        'wallet_recoveries.wait_until',
        'wallet_recoveries.new_address',
        'parties.identity_ref',
        'documents.content_hash',
      ])
      .where('wallet_recoveries.id', '=', id)
      .executeTakeFirst();
  }

  async setRecoveryStatus(id: string, from: 'WAITING' | 'READY', to: 'OBJECTED' | 'READY') {
    await this.db
      .updateTable('wallet_recoveries')
      .set({ status: to, ...(to === 'OBJECTED' && { objected_at: new Date() }) })
      .where('id', '=', id)
      .where('status', '=', from)
      .execute();
  }
}
