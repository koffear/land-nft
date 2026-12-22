import type { DB } from '@land/db';
import { Inject, Injectable } from '@nestjs/common';
import { type Insertable, sql } from 'kysely';
import { DATABASE, type Database } from '../../core/tokens.js';

export interface OutboxArgs {
  kind: 'LOCK' | 'PAYOUT';
  account: string;
  amount: string;
  bankRef: string;
}

/** After this many failed sends the order needs a person (RUNBOOK: ngân hàng không nhận lệnh). */
const MAX_OUTBOX_ATTEMPTS = 5;

@Injectable()
export class PaymentsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  banks() {
    return this.db
      .selectFrom('organizations')
      .select(['id', 'name'])
      .where('kind', '=', 'BANK')
      .where('is_active', '=', true)
      .orderBy('name')
      .execute();
  }

  bank(id: string) {
    return this.db
      .selectFrom('organizations')
      .select('id')
      .where('id', '=', id)
      .where('kind', '=', 'BANK')
      .where('is_active', '=', true)
      .executeTakeFirst();
  }

  /** The lock row and its outbox order commit together, so no order is sent for a lock that was not saved. */
  async requestLock(
    lock: Insertable<DB['bank_locks']> & { id: string },
    args: OutboxArgs,
  ): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await trx.insertInto('bank_locks').values(lock).execute();
      await trx
        .insertInto('chain_outbox')
        .values({
          idempotency_key: `lock:${lock.id}`,
          contract: 'VNDSettlementToken',
          method: 'lock',
          args: JSON.stringify(args),
        })
        .execute();
    });
  }

  unscheduledPayouts() {
    return this.db
      .selectFrom('payouts')
      .select(['id', 'deal_id', 'bank_org_id', 'beneficiary', 'amount'])
      .where('status', '=', 'PENDING')
      .where('bank_ref', 'is', null)
      .orderBy('created_at')
      .execute();
  }

  dealSideParty(dealId: string, role: 'SELLER' | 'BUYER') {
    return this.db
      .selectFrom('deal_parties')
      .select('party_id')
      .where('deal_id', '=', dealId)
      .where('role', '=', role)
      .executeTakeFirst();
  }

  async schedulePayout(id: string, bankRef: string, args: OutboxArgs): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const claimed = await trx
        .updateTable('payouts')
        .set({ bank_ref: bankRef })
        .where('id', '=', id)
        .where('bank_ref', 'is', null)
        .executeTakeFirst();
      if (claimed.numUpdatedRows === 0n) return;
      await trx
        .insertInto('chain_outbox')
        .values({
          idempotency_key: `payout:${id}`,
          contract: 'VNDSettlementToken',
          method: 'payout',
          args: JSON.stringify(args),
        })
        .execute();
    });
  }

  pendingOrders() {
    return this.db
      .selectFrom('chain_outbox')
      .select(['id', 'idempotency_key', 'args', 'attempts'])
      .where('status', '=', 'PENDING')
      .where('attempts', '<', MAX_OUTBOX_ATTEMPTS)
      .orderBy('created_at')
      .execute();
  }

  async markSent(key: string, txHash: string | null): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('chain_outbox')
        .set({ status: 'SENT', attempts: sql`attempts + 1`, tx_hash: txHash, last_error: null })
        .where('idempotency_key', '=', key)
        .execute();
      if (key.startsWith('payout:'))
        await trx
          .updateTable('payouts')
          .set({ status: 'SENT' })
          .where('id', '=', key.slice('payout:'.length))
          .where('status', '=', 'PENDING')
          .execute();
    });
  }

  async markAttemptFailed(key: string, attemptsBefore: number, error: string): Promise<void> {
    const attempts = attemptsBefore + 1;
    await this.db
      .updateTable('chain_outbox')
      .set({
        attempts,
        last_error: error,
        status: attempts >= MAX_OUTBOX_ATTEMPTS ? 'FAILED' : 'PENDING',
      })
      .where('idempotency_key', '=', key)
      .execute();
  }

  /** A repeated callback finds the same row in the same state: applying it twice changes nothing. */
  async applyBankResult(
    key: string,
    status: 'CONFIRMED' | 'FAILED',
    txHash: string | null,
    reason: string | null,
  ): Promise<boolean> {
    return this.db.transaction().execute(async (trx) => {
      const order = await trx
        .updateTable('chain_outbox')
        .set({ status, tx_hash: txHash, last_error: reason })
        .where('idempotency_key', '=', key)
        .returning('id')
        .executeTakeFirst();
      if (!order) return false;
      if (status === 'FAILED' && key.startsWith('lock:'))
        await trx
          .updateTable('bank_locks')
          .set({ status: 'FAILED' })
          .where('id', '=', key.slice('lock:'.length))
          .where('status', '=', 'REQUESTED')
          .execute();
      if (status === 'FAILED' && key.startsWith('payout:'))
        await trx
          .updateTable('payouts')
          .set({ status: 'FAILED' })
          .where('id', '=', key.slice('payout:'.length))
          .where('status', 'in', ['PENDING', 'SENT'])
          .execute();
      return true;
    });
  }
}
