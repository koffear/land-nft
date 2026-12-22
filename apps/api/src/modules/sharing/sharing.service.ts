import { createHash, randomBytes } from 'node:crypto';
import { DomainError, SHAREABLE_FIELDS } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../../core/audit.service.js';
import type { ApiEnv } from '../../core/env.js';
import type { Principal } from '../../core/request.js';
import { ENV } from '../../core/tokens.js';
import { ParcelsRepository } from '../parcels/parcels.repository.js';
import { ParcelsService } from '../parcels/parcels.service.js';
import { SharingRepository } from './sharing.repository.js';

const TOKEN_BYTES = 24;
const DAY_MS = 86_400_000;
/** Version of the consent text shown before sharing; bump it when the wording changes. */
const SHARE_NOTICE_VERSION = 'share-2026-01';

type Field = (typeof SHAREABLE_FIELDS)[number];
const hashToken = (token: string) => createHash('sha256').update(token).digest();

@Injectable()
export class SharingService {
  constructor(
    @Inject(ParcelsRepository) private readonly parcels: ParcelsRepository,
    @Inject(ParcelsService) private readonly records: ParcelsService,
    @Inject(SharingRepository) private readonly repository: SharingRepository,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ENV) private readonly env: ApiEnv,
  ) {}

  async create(
    principal: Principal,
    parcelId: string,
    body: { fields: Field[]; maxViews: number; days: number },
  ) {
    if (!principal.partyId || !(await this.parcels.isCurrentHolder(parcelId, principal.partyId))) {
      throw new DomainError('NOT_FOUND', 'Không có thửa đất này');
    }
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    const grant = await this.repository.create({
      partyId: principal.partyId,
      parcelId,
      tokenHash: hashToken(token),
      fields: [...new Set(body.fields)],
      maxViews: body.maxViews,
      expiresAt: new Date(Date.now() + body.days * DAY_MS),
      noticeVersion: SHARE_NOTICE_VERSION,
    });
    return {
      id: grant.id,
      token,
      url: new URL(`/chia-se/${token}`, this.env.WEB_ORIGIN).toString(),
      expiresAt: grant.expires_at.toISOString(),
    };
  }

  async revoke(principal: Principal, grantId: string): Promise<void> {
    if (!principal.partyId || !(await this.repository.withdraw(grantId, principal.partyId))) {
      throw new DomainError('NOT_FOUND', 'Không có mã chia sẻ này');
    }
  }

  /** Expired, used up and withdrawn codes all answer the same, so a code reveals nothing about itself. */
  async view(principal: Principal, token: string, ip: string | undefined) {
    const grant = await this.repository.spendView(hashToken(token));
    if (!grant)
      throw new DomainError(
        'SHARE_UNAVAILABLE',
        'Mã chia sẻ đã hết hạn, hết lượt xem hoặc đã bị thu hồi',
      );
    const record = await this.records.fullRecord(grant.parcel_id);
    await this.audit.readPersonalData(
      principal,
      'share_grants',
      grant.id,
      'Xem hồ sơ thửa đất qua mã chia sẻ',
      ip,
    );
    const allowed = new Set(grant.fields);
    const pick = <T>(field: Field, value: T) => (allowed.has(field) ? value : undefined);
    return {
      fields: {
        landCode: pick('land_code', record.landCode),
        areaM2: pick('area_m2', record.areaM2),
        landUseCode: pick('land_use_code', record.landUseCode),
        termEnd: pick('term_end', record.termEnd),
        holders: pick(
          'holders',
          record.holders.map(({ fullName, form, share, representative }) => ({
            fullName,
            form,
            share,
            representative,
          })),
        ),
        restrictions: pick(
          'restrictions',
          record.restrictions.map(
            ({ kind, blocking, basisNo, imposedAt, securedAmount, mortgagee }) => ({
              kind,
              blocking,
              basisNo,
              imposedAt,
              securedAmount,
              mortgagee,
            }),
          ),
        ),
        certificate: pick('certificate', record.certificate),
      },
      watermark: {
        viewerId: principal.userId,
        viewedAt: new Date().toISOString(),
        viewsLeft: grant.max_views - grant.views,
      },
      expiresAt: grant.expires_at.toISOString(),
    };
  }
}
