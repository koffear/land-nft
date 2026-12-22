import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class PrivacyRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  consents(partyId: string) {
    return this.db
      .selectFrom('data_consents')
      .select([
        'id',
        'purpose',
        'recipient',
        'notice_version',
        'granted_at',
        'expires_at',
        'withdrawn_at',
      ])
      .where('party_id', '=', partyId)
      .orderBy('granted_at', 'desc')
      .execute();
  }

  async withdraw(partyId: string, id: string): Promise<boolean> {
    const result = await this.db
      .updateTable('data_consents')
      .set({ withdrawn_at: new Date() })
      .where('id', '=', id)
      .where('party_id', '=', partyId)
      .where('withdrawn_at', 'is', null)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  /** Land records and deals must be kept by law, so a person who has either cannot be erased. */
  async mustRetain(partyId: string): Promise<boolean> {
    const holding = await this.db
      .selectFrom('holdings')
      .select('id')
      .where('party_id', '=', partyId)
      .executeTakeFirst();
    const deal = await this.db
      .selectFrom('deal_parties')
      .select('deal_id')
      .where('party_id', '=', partyId)
      .executeTakeFirst();
    return holding !== undefined || deal !== undefined;
  }

  request(values: {
    partyId: string;
    kind: 'ACCESS' | 'CORRECTION' | 'DELETION' | 'RESTRICTION' | 'OBJECTION';
    dueAt: Date;
    status: 'OPEN' | 'COMPLETED' | 'REJECTED';
    legalReason: string | null;
  }) {
    return this.db
      .insertInto('data_subject_requests')
      .values({
        party_id: values.partyId,
        kind: values.kind,
        due_at: values.dueAt,
        status: values.status,
        legal_reason: values.legalReason,
        closed_at: values.status === 'OPEN' ? null : new Date(),
      })
      .returning(['id', 'status', 'legal_reason', 'due_at'])
      .executeTakeFirstOrThrow();
  }

  /** Erasure overwrites the encrypted columns and drops the links (consents, shares, wallets stay revoked). */
  async erase(partyId: string, sealed: Buffer): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('parties')
        .set({
          full_name_enc: sealed,
          id_number_enc: sealed,
          dob_enc: null,
          address_enc: null,
          id_number_hmac: randomBytes(32),
          erased_at: new Date(),
        })
        .where('id', '=', partyId)
        .execute();
      await trx
        .updateTable('data_consents')
        .set({ withdrawn_at: new Date() })
        .where('party_id', '=', partyId)
        .where('withdrawn_at', 'is', null)
        .execute();
    });
  }
}
