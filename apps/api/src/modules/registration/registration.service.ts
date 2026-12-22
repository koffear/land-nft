import { certHash, newSalt, recordHash, registryRef } from '@land/chain';
import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { bytesToHex } from 'viem';
import { AuditService } from '../../core/audit.service.js';
import type { TxRequest } from '@land/chain';
import { ChainService } from '../../core/chain.service.js';
import { certificateRecord, parcelRecord, toBytes } from '../../core/records.js';
import type { Principal } from '../../core/request.js';
import { VaultService } from '../../core/vault.service.js';
import { WalletDirectory } from '../../core/wallet-directory.js';
import { LAND_INFORMATION_SYSTEM, type LandInformationSystem } from '../../gateways/ports.js';
import { DealsService } from '../deals/deals.service.js';
import { DocumentsService } from '../documents/documents.service.js';
import { RegistrationRepository } from './registration.repository.js';

type Registration = NonNullable<Awaited<ReturnType<RegistrationRepository['byId']>>>;

@Injectable()
export class RegistrationService {
  constructor(
    @Inject(RegistrationRepository) private readonly repository: RegistrationRepository,
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(WalletDirectory) private readonly wallets: WalletDirectory,
    @Inject(VaultService) private readonly vault: VaultService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(LAND_INFORMATION_SYSTEM) private readonly lis: LandInformationSystem,
  ) {}

  async submit(
    principal: Principal,
    dealId: string,
    body: {
      dossierNo: string;
      certificate: { serial: string; registryNo: string; issuedOn: string };
    },
  ): Promise<{ id: string; txRequest: TxRequest }> {
    const deal = await this.deals.require(principal, dealId);
    if (deal.state !== 'TAX_PAID' || deal.onchain_deal_id === null)
      throw new DomainError('INVALID_STATE', 'Chỉ trình đăng ký khi đã nộp đủ thuế');
    const { wallet, organizationId } = await this.wallets.staff(principal, 'LAND_OFFICER');
    await this.chain.requireRole('LandEscrow', 'OFFICER_ROLE', wallet);
    const parcel = await this.repository.parcel(deal.parcel_id);
    if (!parcel?.record_salt) throw new DomainError('INVALID_STATE', 'Thửa đất chưa có bản ghi');
    const buyers = await this.repository.buyers(dealId);
    const coHolders = buyers
      .filter((buyer) => buyer.role === 'CO_BUYER')
      .map((buyer) => bytesToHex(buyer.identity_ref));
    const newRecord = recordHash(bytesToHex(parcel.record_salt), parcelRecord(parcel));
    const existing = await this.repository.byDeal(dealId);
    const salt = newSalt();
    const newCert = existing
      ? bytesToHex(existing.cert_hash)
      : certHash(salt, certificateRecord(parcel.land_code, body.certificate));
    const txRequest = await this.chain.prepare(
      'LandEscrow',
      'submitRegistration',
      [BigInt(deal.onchain_deal_id), newCert, newRecord, coHolders],
      wallet,
    );
    if (existing) return { id: existing.id, txRequest };
    const { id } = await this.repository.submit(
      {
        parcel_id: parcel.id,
        serial_enc: this.vault.sealText(body.certificate.serial),
        serial_hmac: this.vault.fingerprint(body.certificate.serial),
        registry_no: body.certificate.registryNo,
        issued_on: body.certificate.issuedOn,
        issued_by: organizationId,
        cert_hash: toBytes(newCert),
        salt: toBytes(salt),
        is_current: false,
      },
      {
        deal_id: dealId,
        land_office_id: organizationId,
        dossier_no: body.dossierNo,
        submitted_at: new Date(),
        officer_id: principal.userId,
      },
    );
    return { id, txRequest };
  }

  private async forDecision(principal: Principal, id: string) {
    const registration = await this.repository.byId(id);
    if (!registration) throw new DomainError('NOT_FOUND', 'Không có hồ sơ đăng ký này');
    await this.deals.require(principal, registration.deal_id);
    // Rule 7 here; registrations_approver_differs and LandEscrow.SamePerson enforce it again.
    if (registration.officer_id === principal.userId)
      throw new DomainError('SAME_PERSON', 'Người trình hồ sơ không được tự ký duyệt');
    if (registration.state !== 'REGISTERING' || registration.onchain_deal_id === null)
      throw new DomainError('INVALID_STATE', 'Hồ sơ không ở bước chờ ký duyệt');
    const { wallet } = await this.wallets.staff(principal, 'LAND_APPROVER');
    await this.chain.requireRole('LandEscrow', 'APPROVER_ROLE', wallet);
    return { registration, onchainId: BigInt(registration.onchain_deal_id), wallet };
  }

  /**
   * Order matters (prompt 8.4): simulate first so a seizure stops us before LIS is written, then book LIS,
   * store the entry (the database allows SETTLED only after REGISTERED), and only then hand out the signature.
   */
  async approve(
    principal: Principal,
    id: string,
    ip: string | undefined,
  ): Promise<{ txRequest: TxRequest }> {
    const { registration, onchainId, wallet } = await this.forDecision(principal, id);
    if (registration.result === 'REJECTED')
      throw new DomainError('INVALID_STATE', 'Hồ sơ đã bị từ chối');
    if (registration.result === 'REGISTERED' && registration.registry_ref) {
      return {
        txRequest: await this.chain.prepare(
          'LandEscrow',
          'approveAndSettle',
          [onchainId, bytesToHex(registration.registry_ref)],
          wallet,
        ),
      };
    }
    await this.chain.prepare(
      'LandEscrow',
      'approveAndSettle',
      [onchainId, registryRef(newSalt(), registration.dossier_no, new Date())],
      wallet,
    );
    const entry = await this.lis.register({
      dossierNo: registration.dossier_no,
      landCode: registration.land_code,
      newHolderIdNumbers: await this.buyerIdNumbers(principal, registration, ip),
    });
    const salt = newSalt();
    const registeredAt = new Date(entry.registeredAt);
    const ref = registryRef(salt, entry.cadastralEntryNo, registeredAt);
    await this.repository.markRegistered(id, {
      approverId: principal.userId,
      entryNo: entry.cadastralEntryNo,
      registeredAt,
      ref: toBytes(ref),
      salt: toBytes(salt),
    });
    return {
      txRequest: await this.chain.prepare(
        'LandEscrow',
        'approveAndSettle',
        [onchainId, ref],
        wallet,
      ),
    };
  }

  private async buyerIdNumbers(
    principal: Principal,
    registration: Registration,
    ip: string | undefined,
  ): Promise<string[]> {
    const buyers = await this.repository.buyers(registration.deal_id);
    for (const buyer of buyers)
      await this.audit.readPersonalData(
        principal,
        'parties',
        buyer.id,
        'Gửi số định danh người nhận chuyển nhượng sang hệ thống thông tin đất đai',
        ip,
      );
    return buyers.map((buyer) => this.vault.openText(buyer.id_number_enc));
  }

  async reject(
    principal: Principal,
    id: string,
    body: { reason: string; reasonDocId: string },
  ): Promise<{ txRequest: TxRequest }> {
    const { registration, onchainId, wallet } = await this.forDecision(principal, id);
    const reason = await this.documents.evidence(principal, body.reasonDocId);
    const txRequest = await this.chain.prepare(
      'LandEscrow',
      'rejectRegistration',
      [onchainId, reason.hash],
      wallet,
    );
    await this.repository.markRejected(registration.id, {
      approverId: principal.userId,
      reason: body.reason,
      documentId: reason.id,
    });
    return { txRequest };
  }
}
