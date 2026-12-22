import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '../../core/env.js';
import { decodeCursor, page } from '../../core/pagination.js';
import type { Principal } from '../../core/request.js';
import { ENV } from '../../core/tokens.js';
import { ListingsRepository } from './listings.repository.js';

/** A listing lapses on its own so stale offers do not linger. */
const LISTING_DAYS = 90;
const DAY_MS = 86_400_000;

@Injectable()
export class ListingsService {
  constructor(
    @Inject(ListingsRepository) private readonly repository: ListingsRepository,
    @Inject(ENV) private readonly env: ApiEnv,
  ) {}

  private enabled(): void {
    if (!this.env.FEATURE_LISTINGS)
      throw new DomainError('FEATURE_DISABLED', 'Chức năng đăng tin chưa bật');
  }

  async list(query: { cursor?: string | undefined; limit: number }) {
    this.enabled();
    const rows = await this.repository.open(decodeCursor(query.cursor), query.limit);
    const { items, nextCursor } = page(rows, query.limit, (row) => row.id);
    return {
      items: items.map((row) => ({
        id: row.id,
        landCode: row.land_code,
        areaM2: row.area_m2,
        landUseCode: row.land_use_code,
        description: row.description,
        planningDisclosed: row.planning_disclosed,
        createdAt: row.created_at.toISOString(),
        expiresAt: row.expires_at.toISOString(),
      })),
      nextCursor,
    };
  }

  async create(
    principal: Principal,
    body: {
      parcelId: string;
      askPrice: string;
      description?: string | undefined;
      planningDisclosed: boolean;
    },
  ) {
    this.enabled();
    if (
      !principal.partyId ||
      !(await this.repository.isRepresentative(body.parcelId, principal.partyId))
    )
      throw new DomainError('NOT_FOUND', 'Không có thửa đất này');
    return this.repository.create({
      ...body,
      partyId: principal.partyId,
      description: body.description ?? null,
      expiresAt: new Date(Date.now() + LISTING_DAYS * DAY_MS),
    });
  }

  async update(principal: Principal, id: string, status: 'OPEN' | 'PAUSED' | 'CLOSED') {
    this.enabled();
    if (!principal.partyId || !(await this.repository.setStatus(id, principal.partyId, status)))
      throw new DomainError('NOT_FOUND', 'Không có tin đăng này');
    return { id, status };
  }
}
