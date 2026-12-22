import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { type Address, type Hex, bytesToHex, getAddress } from 'viem';
import { AuditService } from '../../core/audit.service.js';
import type { TxRequest } from '@land/chain';
import { ChainService } from '../../core/chain.service.js';
import { LegalRuleService, todayInVietnam } from '../legal-rules/legal-rules.service.js';
import { daysToSeconds } from '../../core/records.js';
import type { Principal } from '../../core/request.js';
import { SiweService } from '../../core/siwe.service.js';
import { VaultService } from '../../core/vault.service.js';
import { WalletDirectory } from '../../core/wallet-directory.js';
import { DocumentsService } from '../documents/documents.service.js';
import { IdentityRepository } from './identity.repository.js';

/** How long an on-chain identity stays valid before a new check; an operating choice, not a legal one. */
const IDENTITY_VALID_DAYS = 365;
/** A recovery waits this long so the real owner can object if someone else started it. */
const RECOVERY_WAIT_MS = 72 * 60 * 60 * 1000;
/** The VNeID level needed before a person may hold land on chain. */
const MIN_ASSURANCE_LEVEL = 2;
/** Who may receive land use rights; foreign organizations only lease, so they never receive. */
const CAN_RECEIVE = new Set(['CITIZEN', 'ORGANIZATION', 'OVERSEAS_VN']);

export interface Check {
  rule: string;
  passed: boolean;
  reason: string;
  citation: string;
}

@Injectable()
export class IdentityService {
  constructor(
    @Inject(IdentityRepository) private readonly repository: IdentityRepository,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(WalletDirectory) private readonly wallets: WalletDirectory,
    @Inject(LegalRuleService) private readonly rules: LegalRuleService,
    @Inject(VaultService) private readonly vault: VaultService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(SiweService) private readonly siwe: SiweService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  /** Land officers see every open request with the requester's name; a citizen sees only their own. */
  async recoveries(principal: Principal, ip: string | undefined) {
    const isOfficer = principal.roles.has('LAND_OFFICER');
    if (!isOfficer && !principal.partyId) return [];
    const rows = await this.repository.recoveries(isOfficer ? null : principal.partyId);
    if (isOfficer && rows.length > 0)
      await this.audit.readPersonalData(
        principal,
        'wallet_recoveries',
        'list',
        'Xác nhận khôi phục ví',
        ip,
      );
    const now = new Date();
    return rows.map((row) => ({
      id: row.id,
      // The window ends by the clock, not by a write; show it as ready so the officer gets the button.
      status: row.status === 'WAITING' && row.wait_until <= now ? 'READY' : row.status,
      waitUntil: row.wait_until.toISOString(),
      newWallet: getAddress(row.new_address.trim()),
      evidenceDocId: row.evidence_doc,
      createdAt: row.created_at.toISOString(),
      fullName: this.vault.openText(row.full_name_enc),
    }));
  }

  async pending(principal: Principal, ip: string | undefined) {
    const rows = await this.repository.pending();
    for (const row of rows)
      await this.audit.readPersonalData(
        principal,
        'parties',
        row.id,
        'Kiểm tra điều kiện nhận đất trước khi định danh trên chuỗi',
        ip,
      );
    return Promise.all(
      rows.map(async (row) => ({
        partyId: row.id,
        kind: row.kind,
        fullName: this.vault.openText(row.full_name_enc),
        wallet: getAddress(row.address.trim()),
        checks: await this.checks(row.id, row.kind),
      })),
    );
  }

  private async checks(partyId: string, kind: string): Promise<Check[]> {
    const rule = await this.rules.resolve('TRANSFER_CONDITIONS', todayInVietnam());
    const verification = await this.repository.latestVerification(partyId);
    const verified =
      verification?.result === 'APPROVED' && verification.assurance_level >= MIN_ASSURANCE_LEVEL;
    return [
      {
        rule: 'IDENTITY_VERIFIED',
        passed: verified,
        reason: verified ? 'Đã xác minh qua VNeID mức 2' : 'Chưa có kết quả xác minh VNeID mức 2',
        citation: rule.citation,
      },
      {
        rule: 'CAN_RECEIVE_LAND',
        passed: CAN_RECEIVE.has(kind),
        reason: CAN_RECEIVE.has(kind)
          ? 'Thuộc nhóm được nhận quyền sử dụng đất'
          : 'Tổ chức nước ngoài không nhận chuyển nhượng',
        citation: rule.citation,
      },
    ];
  }

  async registerTx(
    principal: Principal,
    partyId: string,
  ): Promise<{ txRequest: TxRequest; checks: Check[] }> {
    const party = await this.repository.party(partyId);
    if (!party) throw new DomainError('NOT_FOUND', 'Không có chủ thể này hoặc chưa gắn ví');
    const checks = await this.checks(party.id, party.kind);
    if (!checks[0]?.passed)
      throw new DomainError('NOT_ELIGIBLE', 'Chưa xác minh danh tính đủ mức', {
        rule: 'IDENTITY_VERIFIED',
      });
    const { wallet } = await this.wallets.staff(principal, 'LAND_OFFICER');
    await this.chain.requireRole('IdentityRegistry', 'IDENTITY_ROLE', wallet);
    const validUntil = (await this.chain.now()) + daysToSeconds(IDENTITY_VALID_DAYS);
    const canReceive = checks.every((check) => check.passed);
    const txRequest = await this.chain.prepare(
      'IdentityRegistry',
      'register',
      [bytesToHex(party.identity_ref), getAddress(party.address.trim()), validUntil, canReceive],
      wallet,
    );
    return { txRequest, checks };
  }

  /** The person proves the new wallet by signing with it; the old one is gone. */
  async requestRecovery(
    principal: Principal,
    body: { message: string; signature: Hex; evidenceDocId: string },
  ) {
    if (!principal.partyId)
      throw new DomainError('FORBIDDEN', 'Chỉ người dân đã định danh mới khôi phục ví');
    const newAddress = await this.siwe.verify(body.message, body.signature);
    if (await this.repository.walletExists(newAddress.toLowerCase()))
      throw new DomainError('CONFLICT', 'Ví mới đã được dùng');
    const party = await this.repository.party(principal.partyId);
    if (!party) throw new DomainError('WALLET_NOT_BOUND', 'Bạn chưa có ví để thay');
    const evidence = await this.documents.evidence(principal, body.evidenceDocId);
    const recovery = await this.repository.createRecovery({
      partyId: party.id,
      oldWalletId: party.walletId,
      newAddress: newAddress.toLowerCase(),
      evidenceDoc: evidence.id,
      waitUntil: new Date(Date.now() + RECOVERY_WAIT_MS),
    });
    return {
      id: recovery.id,
      status: recovery.status,
      waitUntil: recovery.wait_until.toISOString(),
    };
  }

  /** OBJECT: the person stops it. CONFIRM: an officer, after the wait, prepares replaceWallet. */
  async advanceRecovery(principal: Principal, id: string, action: 'OBJECT' | 'CONFIRM') {
    const recovery = await this.repository.recovery(id);
    const isOfficer = principal.roles.has('LAND_OFFICER');
    if (!recovery || (recovery.party_id !== principal.partyId && !isOfficer))
      throw new DomainError('NOT_FOUND', 'Không có yêu cầu này');
    if (action === 'OBJECT') {
      if (recovery.party_id !== principal.partyId)
        throw new DomainError('FORBIDDEN', 'Chỉ chính người đó được phản đối');
      if (recovery.status !== 'WAITING')
        throw new DomainError('INVALID_STATE', 'Yêu cầu không còn trong thời gian chờ');
      await this.repository.setRecoveryStatus(id, 'WAITING', 'OBJECTED');
      return { id, status: 'OBJECTED' as const };
    }
    if (!isOfficer) throw new DomainError('FORBIDDEN', 'Cần cán bộ đất đai xác nhận');
    if (recovery.status === 'WAITING' && recovery.wait_until > new Date()) {
      throw new DomainError('INVALID_STATE', 'Chưa hết thời gian chờ phản đối', {
        waitUntil: recovery.wait_until.toISOString(),
      });
    }
    if (recovery.status !== 'WAITING' && recovery.status !== 'READY')
      throw new DomainError('INVALID_STATE', 'Yêu cầu đã kết thúc');
    const { wallet } = await this.wallets.staff(principal, 'LAND_OFFICER');
    await this.chain.requireRole('IdentityRegistry', 'IDENTITY_ROLE', wallet);
    const newWallet: Address = getAddress(recovery.new_address.trim());
    const txRequest = await this.chain.prepare(
      'IdentityRegistry',
      'replaceWallet',
      [bytesToHex(recovery.identity_ref), newWallet, bytesToHex(recovery.content_hash)],
      wallet,
    );
    await this.repository.setRecoveryStatus(id, 'WAITING', 'READY');
    return { id, status: 'READY' as const, txRequest };
  }
}
