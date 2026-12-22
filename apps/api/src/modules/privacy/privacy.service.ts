import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { Principal } from '../../core/request.js';
import { VaultService } from '../../core/vault.service.js';
import { LegalRuleService, todayInVietnam } from '../legal-rules/legal-rules.service.js';
import { PrivacyRepository } from './privacy.repository.js';

const DAY_MS = 86_400_000;
const ERASED = 'Đã xóa theo yêu cầu';

@Injectable()
export class PrivacyService {
  constructor(
    @Inject(PrivacyRepository) private readonly repository: PrivacyRepository,
    @Inject(LegalRuleService) private readonly rules: LegalRuleService,
    @Inject(VaultService) private readonly vault: VaultService,
  ) {}

  private party(principal: Principal): string {
    if (!principal.partyId)
      throw new DomainError('FORBIDDEN', 'Chỉ người dân đã định danh có dữ liệu cá nhân ở đây');
    return principal.partyId;
  }

  async consents(principal: Principal) {
    const rows = await this.repository.consents(this.party(principal));
    return rows.map((row) => ({
      id: row.id,
      purpose: row.purpose,
      recipient: row.recipient,
      noticeVersion: row.notice_version,
      grantedAt: row.granted_at.toISOString(),
      expiresAt: row.expires_at?.toISOString() ?? null,
      withdrawnAt: row.withdrawn_at?.toISOString() ?? null,
    }));
  }

  async withdraw(principal: Principal, id: string): Promise<void> {
    if (!(await this.repository.withdraw(this.party(principal), id)))
      throw new DomainError('NOT_FOUND', 'Không có sự đồng ý này');
  }

  async request(
    principal: Principal,
    kind: 'ACCESS' | 'CORRECTION' | 'DELETION' | 'RESTRICTION' | 'OBJECTION',
  ) {
    const partyId = this.party(principal);
    const rule = await this.rules.resolve('DATA_SUBJECT_RESPONSE', todayInVietnam());
    const dueAt = new Date(
      Date.now() + Number(LegalRuleService.text(rule, 'response_days')) * DAY_MS,
    );
    if (kind !== 'DELETION')
      return this.view(
        await this.repository.request({ partyId, kind, dueAt, status: 'OPEN', legalReason: null }),
      );
    if (await this.repository.mustRetain(partyId)) {
      return this.view(
        await this.repository.request({
          partyId,
          kind,
          dueAt,
          status: 'REJECTED',
          legalReason:
            'Hồ sơ đất đai và giao dịch phải lưu trữ theo quy định; dữ liệu được giữ và chỉ dùng cho mục đích đó',
        }),
      );
    }
    await this.repository.erase(partyId, this.vault.sealText(ERASED));
    return this.view(
      await this.repository.request({
        partyId,
        kind,
        dueAt,
        status: 'COMPLETED',
        legalReason: null,
      }),
    );
  }

  private view(row: { id: string; status: string; legal_reason: string | null; due_at: Date }) {
    return {
      id: row.id,
      status: row.status,
      legalReason: row.legal_reason,
      dueAt: row.due_at.toISOString(),
    };
  }
}
