import { landKey, landRegistryAbi } from '@land/chain';
import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { type Hex, bytesToHex } from 'viem';
import { AuditService } from '../../core/audit.service.js';
import { ChainService } from '../../core/chain.service.js';
import { decodeCursor, page } from '../../core/pagination.js';
import type { Principal } from '../../core/request.js';
import { VaultService } from '../../core/vault.service.js';
import { ParcelsRepository } from './parcels.repository.js';

type PublicRow = NonNullable<Awaited<ReturnType<ParcelsRepository['publicByCode']>>>;

function publicView(row: PublicRow) {
  return {
    landCode: row.land_code,
    provinceCode: row.province_code,
    communeCode: row.commune_code,
    mapSheetNo: row.map_sheet_no,
    parcelNo: row.parcel_no,
    areaM2: row.area_m2,
    landUseCode: row.land_use_code,
    termEnd: row.term_end,
    transferBlocked: row.transfer_blocked,
    warnings: row.warnings,
  };
}

@Injectable()
export class ParcelsService {
  constructor(
    @Inject(ParcelsRepository) private readonly repository: ParcelsRepository,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(VaultService) private readonly vault: VaultService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async search(query: { q?: string | undefined; cursor?: string | undefined; limit: number }) {
    const rows = await this.repository.searchPublic(
      query.q,
      decodeCursor(query.cursor),
      query.limit,
    );
    const { items, nextCursor } = page(rows, query.limit, (row) => row.land_code ?? '');
    return { items: items.map(publicView), nextCursor };
  }

  async publicDetail(landCode: string) {
    const row = await this.repository.publicByCode(landCode);
    if (!row) throw new DomainError('NOT_FOUND', 'Không có thửa đất với mã này');
    return { ...publicView(row), recordHash: row.record_hash ? bytesToHex(row.record_hash) : null };
  }

  /** Compares the public record with LandRegistry directly, so a reader need not trust this server. */
  async verify(landCode: string) {
    const row = await this.repository.publicByCode(landCode);
    if (!row) throw new DomainError('NOT_FOUND', 'Không có thửa đất với mã này');
    const registry = { address: this.chain.address('LandRegistry'), abi: landRegistryAbi } as const;
    const tokenId = await this.chain.client.readContract({
      ...registry,
      functionName: 'tokenOfLand',
      args: [landKey(landCode)],
    });
    if (tokenId === 0n)
      return { landCode, onChain: false, recordHashMatches: false, transferBlockedMatches: false };
    const [onChain, blockingFlags] = await Promise.all([
      this.chain.client.readContract({ ...registry, functionName: 'parcelOf', args: [tokenId] }),
      this.chain.client.readContract({ ...registry, functionName: 'BLOCKING_FLAGS' }),
    ]);
    const dbHash: Hex | null = row.record_hash ? bytesToHex(row.record_hash) : null;
    return {
      landCode,
      onChain: true,
      recordHashMatches: dbHash === onChain.recordHash,
      transferBlockedMatches:
        row.transfer_blocked === ((onChain.restrictions & blockingFlags) !== 0),
      chainId: this.chain.deployment.chainId,
      registry: registry.address,
    };
  }

  async mine(principal: Principal) {
    if (!principal.partyId) return [];
    const rows = await this.repository.mine(principal.partyId);
    return rows.map((row) => ({
      id: row.id,
      landCode: row.land_code,
      areaM2: row.area_m2,
      landUseCode: row.land_use_code,
      status: row.status,
      form: row.form,
      representative: row.is_representative,
      share: row.share,
    }));
  }

  /** Holders and officers only; anyone else gets 404 so the parcel's existence is not revealed (prompt 9.2). */
  async detail(principal: Principal, id: string, ip: string | undefined) {
    const allowed =
      principal.roles.size > 0 ||
      (principal.partyId !== null &&
        (await this.repository.isCurrentHolder(id, principal.partyId)));
    if (!allowed) throw new DomainError('NOT_FOUND', 'Không có thửa đất này');
    const detail = await this.fullRecord(id);
    await this.audit.readPersonalData(
      principal,
      'parcels',
      id,
      'Xem người sử dụng đất của thửa',
      ip,
    );
    return detail;
  }

  /** Officers who act on a parcel know it by its land code, as written on the decision they apply. */
  async staffDetail(principal: Principal, landCode: string, ip: string | undefined) {
    const row = await this.repository.idByCode(landCode);
    if (!row) throw new DomainError('NOT_FOUND', 'Không có thửa đất này');
    return this.detail(principal, row.id, ip);
  }

  /** Everything known about a parcel, names decrypted; callers filter it and record the read. */
  async fullRecord(id: string) {
    const parcel = await this.repository.byId(id);
    if (!parcel) throw new DomainError('NOT_FOUND', 'Không có thửa đất này');
    const [holders, restrictions, certificate] = await Promise.all([
      this.repository.currentHolders(id),
      this.repository.openRestrictions(id),
      this.repository.currentCertificate(id),
    ]);
    return {
      id: parcel.id,
      landCode: parcel.land_code,
      provinceCode: parcel.province_code,
      communeCode: parcel.commune_code,
      mapSheetNo: parcel.map_sheet_no,
      parcelNo: parcel.parcel_no,
      areaM2: parcel.area_m2,
      landUseCode: parcel.land_use_code,
      termEnd: parcel.term_end,
      status: parcel.status,
      tokenId: parcel.token_id,
      recordVersion: parcel.record_version,
      holders: holders.map((holder) => ({
        partyId: holder.partyId,
        fullName: this.vault.openText(holder.full_name_enc),
        form: holder.form,
        share: holder.share,
        representative: holder.is_representative,
      })),
      restrictions: restrictions.map((restriction) => ({
        id: restriction.id,
        kind: restriction.kind,
        blocking: restriction.is_blocking,
        basisNo: restriction.basis_no,
        imposedAt: restriction.imposed_at.toISOString(),
        onChain: restriction.imposed_tx !== null,
        securedAmount: restriction.secured_amount,
        mortgagee: restriction.mortgagee,
      })),
      certificate: certificate
        ? { registryNo: certificate.registry_no, issuedOn: certificate.issued_on }
        : null,
    };
  }
}
