import type { identityRegistryAbi } from '@land/chain';
import type { EventHandlers } from './event-types.js';
import { type EventContext, Unmatched, documentIdByHash, lower, toBytes } from './context.js';
import type { Hex } from 'viem';

const SECONDS_TO_MS = 1000;

async function partyByIdentity(context: EventContext, identityId: Hex) {
  return context.trx
    .selectFrom('parties')
    .select(['id', 'user_id'])
    .where('identity_ref', '=', toBytes(identityId))
    .executeTakeFirst();
}

export const identityHandlers: EventHandlers<
  typeof identityRegistryAbi,
  'IdentityRegistered' | 'IdentityStatusChanged' | 'WalletReplaced'
> = {
  IdentityRegistered: async (context, { identityId, wallet, validUntil, canReceiveLand }) => {
    const party = await partyByIdentity(context, identityId);
    if (!party) return new Unmatched('Không có chủ thể với identityId này');
    const bound = await context.trx
      .updateTable('wallets')
      .set({ bind_tx: context.txHash })
      .where('address', '=', lower(wallet))
      .where('party_id', '=', party.id)
      .executeTakeFirst();
    if (bound.numUpdatedRows === 0n)
      return new Unmatched('Ví trên chuỗi chưa được gắn với chủ thể');
    await context.trx
      .updateTable('parties')
      .set({
        verified_until: new Date(Number(validUntil) * SECONDS_TO_MS),
        can_receive_land: canReceiveLand,
      })
      .where('id', '=', party.id)
      .execute();
    return undefined;
  },

  IdentityStatusChanged: async (context, { identityId, active }) => {
    const party = await partyByIdentity(context, identityId);
    if (!party) return new Unmatched('Không có chủ thể với identityId này');
    if (party.user_id !== null) {
      await context.trx
        .updateTable('users')
        .set({ status: active ? 'ACTIVE' : 'SUSPENDED' })
        .where('id', '=', party.user_id)
        .execute();
    }
    return undefined;
  },

  WalletReplaced: async (context, { identityId, oldWallet, newWallet, evidenceHash }) => {
    const party = await partyByIdentity(context, identityId);
    if (!party) return new Unmatched('Không có chủ thể với identityId này');
    const evidenceDoc = await documentIdByHash(context, evidenceHash);
    const recovery = await context.trx
      .selectFrom('wallet_recoveries')
      .innerJoin('wallets', 'wallets.id', 'wallet_recoveries.old_wallet_id')
      .select(['wallet_recoveries.id', 'wallets.id as oldWalletId', 'wallets.custody'])
      .where('wallet_recoveries.party_id', '=', party.id)
      .where('wallets.address', '=', lower(oldWallet))
      .where('wallet_recoveries.new_address', '=', lower(newWallet))
      .where('wallet_recoveries.evidence_doc', '=', evidenceDoc ?? null)
      .where('wallet_recoveries.status', '=', 'READY')
      .executeTakeFirst();
    if (!recovery) return new Unmatched('Không có yêu cầu khôi phục ví sẵn sàng khớp sự kiện');
    // Old wallet stops being current first: one current wallet per party at any time.
    await context.trx
      .updateTable('wallets')
      .set({ is_current: false, revoked_at: context.blockTime, revoke_reason: 'WALLET_RECOVERY' })
      .where('id', '=', recovery.oldWalletId)
      .execute();
    const created = await context.trx
      .insertInto('wallets')
      .values({
        party_id: party.id,
        address: lower(newWallet),
        custody: recovery.custody,
        bind_tx: context.txHash,
        bound_at: context.blockTime,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await context.trx
      .updateTable('wallets')
      .set({ replaced_by: created.id })
      .where('id', '=', recovery.oldWalletId)
      .execute();
    await context.trx
      .updateTable('wallet_recoveries')
      .set({ status: 'COMPLETED', tx_hash: context.txHash })
      .where('id', '=', recovery.id)
      .execute();
    return undefined;
  },
};
