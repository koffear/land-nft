import type { Deployment } from '@land/chain';
import type { DB } from '@land/db';
import type { Transaction } from 'kysely';
import type { Address, Hex } from 'viem';

export interface EventContext {
  trx: Transaction<DB>;
  chainId: number;
  txHash: Hex;
  logIndex: number;
  blockTime: Date;
  contracts: Deployment['contracts'];
}

/** The event is kept in chain_events but no record matches it: reported, never guessed (prompt 8.3). */
export class Unmatched {
  constructor(readonly reason: string) {}
}

export type Handler<Args> = (context: EventContext, args: Args) => Promise<Unmatched | undefined>;

export const toBytes = (hex: Hex): Buffer => Buffer.from(hex.slice(2), 'hex');
export const lower = (address: Address): string => address.toLowerCase();

export async function documentIdByHash(
  context: EventContext,
  hash: Hex,
): Promise<string | undefined> {
  const row = await context.trx
    .selectFrom('documents')
    .select('id')
    .where('content_hash', '=', toBytes(hash))
    .executeTakeFirst();
  return row?.id;
}

/** Staff sign with wallets bound to their organization; the user behind it is the actor. */
export async function staffOf(
  context: EventContext,
  address: Address,
): Promise<{ userId: string | null; organizationId: string | null } | undefined> {
  const row = await context.trx
    .selectFrom('wallets')
    .select(['staff_user_id', 'organization_id'])
    .where('address', '=', lower(address))
    .executeTakeFirst();
  return row && { userId: row.staff_user_id, organizationId: row.organization_id };
}

export async function partyOfWallet(
  context: EventContext,
  address: Address,
): Promise<string | undefined> {
  const row = await context.trx
    .selectFrom('wallets')
    .select('party_id')
    .where('address', '=', lower(address))
    .executeTakeFirst();
  return row?.party_id ?? undefined;
}

export async function parcelIdByToken(
  context: EventContext,
  tokenId: bigint,
): Promise<string | undefined> {
  const row = await context.trx
    .selectFrom('parcels')
    .select('id')
    .where('token_id', '=', tokenId.toString())
    .executeTakeFirst();
  return row?.id;
}

export async function dealByOnchainId(context: EventContext, dealId: bigint) {
  return context.trx
    .selectFrom('deals')
    .selectAll()
    .where('onchain_deal_id', '=', dealId.toString())
    .executeTakeFirst();
}
