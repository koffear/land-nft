import { type landRegistryAbi, landKey } from '@land/chain';
import {
  type RestrictionKind,
  changeKindFromChain,
  changePayloadSchema,
  restrictionsFromBitmask,
} from '@land/domain';
import type { Address, Hex } from 'viem';
import {
  type EventContext,
  Unmatched,
  documentIdByHash,
  lower,
  parcelIdByToken,
  staffOf,
  toBytes,
} from './context.js';
import type { EventHandlers } from './event-types.js';
import { replaceHoldings } from './holdings.js';

async function decide(
  context: EventContext,
  proposalId: bigint,
  approver: Address,
  status: 'ONCHAIN_CONFIRMED' | 'REJECTED',
) {
  const approverId = (await staffOf(context, approver))?.userId ?? null;
  return context.trx
    .updateTable('change_requests')
    .set({ status, approver_id: approverId, decided_at: context.blockTime })
    .where('onchain_proposal_id', '=', proposalId.toString())
    .returning(['id', 'kind', 'parcel_id', 'payload'])
    .executeTakeFirst();
}

async function applyApprovedChange(
  context: EventContext,
  change: NonNullable<Awaited<ReturnType<typeof decide>>>,
): Promise<Unmatched | undefined> {
  const payload = changePayloadSchema.safeParse(change.payload);
  if (!payload.success)
    return new Unmatched(`payload của hồ sơ không hợp lệ: ${payload.error.message}`);
  const parcelId = change.parcel_id;
  if (parcelId === null) return new Unmatched('Hồ sơ không gắn thửa đất');
  const { holding, lineage } = payload.data;
  // WALLET_RECOVERY keeps holdings: the holder is the same person with a new wallet.
  if (change.kind === 'MINT' || change.kind === 'TRANSFER_NON_SALE') {
    if (!holding) return new Unmatched(`Hồ sơ ${change.kind} thiếu người sử dụng đất mới`);
    await replaceHoldings(context, parcelId, holding);
  } else if (change.kind === 'UPDATE_RECORD' && holding) {
    await replaceHoldings(context, parcelId, holding);
  } else if (change.kind === 'RETIRE' && lineage) {
    await context.trx
      .insertInto('parcel_lineage')
      .values(
        lineage.childParcelIds.map((childId) => ({
          parent_id: parcelId,
          child_id: childId,
          change_type: lineage.changeType,
        })),
      )
      .execute();
  }
  return undefined;
}

/** A lift is matched by the requested lift document, or for a mortgage cleared at settlement by registryRef. */
async function liftBasis(
  context: EventContext,
  parcelId: string,
  kind: RestrictionKind,
  basis: Hex,
  actor: Address,
) {
  const requested = await context.trx
    .selectFrom('restrictions')
    .innerJoin('documents', 'documents.id', 'restrictions.lift_requested_doc')
    .select(['restrictions.id', 'restrictions.lift_requested_doc as basisDoc'])
    .where('restrictions.parcel_id', '=', parcelId)
    .where('restrictions.kind', '=', kind)
    .where('restrictions.lifted_at', 'is', null)
    .where('documents.content_hash', '=', toBytes(basis))
    .executeTakeFirst();
  if (requested) return requested;
  if (kind !== 'MORTGAGE' || lower(actor) !== lower(context.contracts.LandEscrow)) return undefined;
  return context.trx
    .selectFrom('restrictions')
    .innerJoin('deals', 'deals.parcel_id', 'restrictions.parcel_id')
    .innerJoin('registrations', 'registrations.deal_id', 'deals.id')
    .select(['restrictions.id', 'deals.release_doc as basisDoc'])
    .where('restrictions.parcel_id', '=', parcelId)
    .where('restrictions.kind', '=', 'MORTGAGE')
    .where('restrictions.lifted_at', 'is', null)
    .where('registrations.registry_ref', '=', toBytes(basis))
    .executeTakeFirst();
}

export const registryHandlers: EventHandlers<
  typeof landRegistryAbi,
  | 'ChangeProposed'
  | 'ChangeApproved'
  | 'ChangeRejected'
  | 'RecordMinted'
  | 'RecordUpdated'
  | 'RecordRetired'
  | 'RestrictionChanged'
  | 'MortgageRegistered'
> = {
  ChangeProposed: async (context, { proposalId, kind, tokenId, legalBasisHash }) => {
    const changeKind = changeKindFromChain(kind);
    const parcelId = changeKind === 'MINT' ? undefined : await parcelIdByToken(context, tokenId);
    const matched = await context.trx
      .updateTable('change_requests')
      .set({ onchain_proposal_id: proposalId.toString() })
      .where('status', '=', 'SUBMITTED')
      .where('onchain_proposal_id', 'is', null)
      .where('kind', '=', changeKind)
      .where('legal_basis_doc', 'in', (query) =>
        query
          .selectFrom('documents')
          .select('id')
          .where('content_hash', '=', toBytes(legalBasisHash)),
      )
      .$if(parcelId !== undefined, (query) => query.where('parcel_id', '=', parcelId ?? ''))
      .executeTakeFirst();
    return matched.numUpdatedRows === 0n
      ? new Unmatched('Không có hồ sơ đã trình khớp căn cứ pháp lý')
      : undefined;
  },

  ChangeApproved: async (context, { proposalId, approver }) => {
    const change = await decide(context, proposalId, approver, 'ONCHAIN_CONFIRMED');
    return change
      ? applyApprovedChange(context, change)
      : new Unmatched('Không có hồ sơ với proposalId này');
  },

  ChangeRejected: async (context, { proposalId, approver }) => {
    const change = await decide(context, proposalId, approver, 'REJECTED');
    return change ? undefined : new Unmatched('Không có hồ sơ với proposalId này');
  },

  RecordMinted: async (context, { tokenId, landKey: key }) => {
    const candidates = await context.trx
      .selectFrom('parcels')
      .select(['id', 'land_code'])
      .where('token_id', 'is', null)
      .where('status', '=', 'ACTIVE')
      .execute();
    const parcel = candidates.find((candidate) => landKey(candidate.land_code) === key);
    if (!parcel) return new Unmatched('Không có thửa đất chưa cấp bản ghi khớp landKey');
    await context.trx
      .updateTable('parcels')
      .set({ token_id: tokenId.toString(), updated_at: context.blockTime })
      .where('id', '=', parcel.id)
      .execute();
    return undefined;
  },

  RecordUpdated: async (context, { tokenId, version, certHash, recordHash }) => {
    const parcelId = await parcelIdByToken(context, tokenId);
    if (!parcelId) return new Unmatched('Không có thửa đất với tokenId này');
    await context.trx
      .updateTable('parcels')
      .set({
        record_version: version.toString(),
        record_hash: toBytes(recordHash),
        updated_at: context.blockTime,
      })
      .where('id', '=', parcelId)
      .execute();
    const certificate = await context.trx
      .selectFrom('certificates')
      .select(['id', 'is_current'])
      .where('parcel_id', '=', parcelId)
      .where('cert_hash', '=', toBytes(certHash))
      .executeTakeFirst();
    if (!certificate) return new Unmatched('Không có Giấy chứng nhận khớp certHash');
    if (!certificate.is_current) {
      // One current certificate per parcel: retire the old one before promoting the new one.
      await context.trx
        .updateTable('certificates')
        .set({ is_current: false, superseded_at: context.blockTime })
        .where('parcel_id', '=', parcelId)
        .where('is_current', '=', true)
        .execute();
      await context.trx
        .updateTable('certificates')
        .set({ is_current: true })
        .where('id', '=', certificate.id)
        .execute();
    }
    return undefined;
  },

  RecordRetired: async (context, { tokenId }) => {
    const retired = await context.trx
      .updateTable('parcels')
      .set({ status: 'RETIRED', updated_at: context.blockTime })
      .where('token_id', '=', tokenId.toString())
      .executeTakeFirst();
    return retired.numUpdatedRows === 0n
      ? new Unmatched('Không có thửa đất với tokenId này')
      : undefined;
  },

  RestrictionChanged: async (context, { tokenId, flag, imposed, legalBasisHash, actor }) => {
    const parcelId = await parcelIdByToken(context, tokenId);
    if (!parcelId) return new Unmatched('Không có thửa đất với tokenId này');
    const [kind] = restrictionsFromBitmask(flag);
    if (kind === undefined) return new Unmatched(`Cờ hạn chế ${flag} không xác định`);
    if (imposed) {
      const matched = await context.trx
        .updateTable('restrictions')
        .set({ imposed_tx: context.txHash })
        .where('parcel_id', '=', parcelId)
        .where('kind', '=', kind)
        .where('lifted_at', 'is', null)
        .where('imposed_tx', 'is', null)
        .where('basis_doc', '=', (await documentIdByHash(context, legalBasisHash)) ?? null)
        .executeTakeFirst();
      return matched.numUpdatedRows === 0n
        ? new Unmatched('Không có hồ sơ hạn chế khớp căn cứ')
        : undefined;
    }
    const lift = await liftBasis(context, parcelId, kind, legalBasisHash, actor);
    if (!lift) return new Unmatched('Không có đề nghị gỡ hạn chế khớp căn cứ');
    await context.trx
      .updateTable('restrictions')
      .set({
        lifted_at: context.blockTime,
        lift_basis_doc: lift.basisDoc,
        lifted_by: (await staffOf(context, actor))?.userId ?? null,
        lifted_tx: context.txHash,
      })
      .where('id', '=', lift.id)
      .execute();
    return undefined;
  },

  MortgageRegistered: async (context, { tokenId, lender, legalBasisHash }) => {
    const parcelId = await parcelIdByToken(context, tokenId);
    const lenderOrg = (await staffOf(context, lender))?.organizationId;
    if (!parcelId || !lenderOrg)
      return new Unmatched('Không xác định được thửa đất hoặc ngân hàng nhận thế chấp');
    const matched = await context.trx
      .updateTable('restrictions')
      .set({ mortgagee_org_id: lenderOrg })
      .where('parcel_id', '=', parcelId)
      .where('kind', '=', 'MORTGAGE')
      .where('lifted_at', 'is', null)
      .where('basis_doc', '=', (await documentIdByHash(context, legalBasisHash)) ?? null)
      .executeTakeFirst();
    return matched.numUpdatedRows === 0n
      ? new Unmatched('Không có hồ sơ thế chấp khớp căn cứ')
      : undefined;
  },
};
