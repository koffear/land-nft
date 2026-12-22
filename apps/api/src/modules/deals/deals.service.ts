import { identityRegistryAbi, landEscrowAbi } from '@land/chain';
import { DomainError, WARNING_RESTRICTIONS } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { type Address, bytesToHex } from 'viem';
import { AuditService } from '../../core/audit.service.js';
import { ChainService } from '../../core/chain.service.js';
import { decodeCursor, page } from '../../core/pagination.js';
import { daysToSeconds, secondsToDate, toBytes } from '../../core/records.js';
import type { Principal } from '../../core/request.js';
import { VaultService } from '../../core/vault.service.js';
import { AmlService } from '../aml/aml.service.js';
import { DocumentsService } from '../documents/documents.service.js';
import { type Check } from '../identity/identity.service.js';
import { LegalRuleService, todayInVietnam } from '../legal-rules/legal-rules.service.js';
import { type DealSide, nextSteps, stepsFor } from './deal-steps.js';
import { DealsRepository } from './deals.repository.js';

type Deal = NonNullable<Awaited<ReturnType<DealsRepository['visibleDeal']>>>;

export interface DealInput {
  parcelId: string;
  buyerWallet: string;
  price: string;
  deposit: string;
  fundByDays: number;
  notarizeByDays: number;
  termsDocId: string;
}

@Injectable()
export class DealsService {
  constructor(
    @Inject(DealsRepository) private readonly repository: DealsRepository,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(LegalRuleService) private readonly rules: LegalRuleService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(VaultService) private readonly vault: VaultService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(AmlService) private readonly aml: AmlService,
  ) {}

  /** Each check names the rule it applies so the screen can explain a refusal (prompt 9.4). */
  async eligibility(
    principal: Principal,
    input: { parcelId: string; buyerWallet: string },
  ): Promise<{ eligible: boolean; checks: Check[]; warnings: string[] }> {
    const { citation } = await this.rules.resolve('TRANSFER_CONDITIONS', todayInVietnam());
    const parcel = await this.repository.parcel(input.parcelId);
    const holders = parcel ? await this.repository.currentHolders(parcel.id) : [];
    if (!parcel || !holders.some((holder) => holder.party_id === principal.partyId))
      throw new DomainError('NOT_FOUND', 'Không có thửa đất này');
    const restrictions = await this.repository.openRestrictions(parcel.id);
    const buyer = input.buyerWallet as Address;
    const identity = {
      address: this.chain.address('IdentityRegistry'),
      abi: identityRegistryAbi,
    } as const;
    const [buyerVerified, buyerCanReceive] = await Promise.all([
      this.chain.client.readContract({ ...identity, functionName: 'isVerified', args: [buyer] }),
      this.chain.client.readContract({ ...identity, functionName: 'canReceive', args: [buyer] }),
    ]);
    const mortgage = restrictions.find((restriction) => restriction.kind === 'MORTGAGE');
    const warnings = restrictions
      .filter((restriction) => WARNING_RESTRICTIONS.includes(restriction.kind))
      .map((restriction) => restriction.kind);
    const check = (rule: string, passed: boolean, ok: string, failed: string): Check => ({
      rule,
      passed,
      reason: passed ? ok : failed,
      citation,
    });
    const checks = [
      check(
        'SELLER_IS_REPRESENTATIVE',
        holders.some((holder) => holder.party_id === principal.partyId && holder.is_representative),
        'Bạn là người đại diện đứng tên',
        'Chỉ người đại diện đứng tên mới lập được giao dịch bán',
      ),
      check(
        'RECORD_ON_CHAIN',
        parcel.token_id !== null && parcel.status === 'ACTIVE',
        'Thửa đất đã có bản ghi',
        'Thửa đất chưa có bản ghi hợp lệ',
      ),
      check(
        'NOT_BLOCKED',
        !restrictions.some((restriction) => restriction.is_blocking),
        'Không có hạn chế chặn chuyển nhượng',
        'Thửa đất đang bị hạn chế chuyển nhượng',
      ),
      check(
        'NOT_IN_DEAL',
        !(await this.repository.lockedDealOn(parcel.id)),
        'Không có giao dịch khác đang giữ thửa đất',
        'Thửa đất đang có người đặt cọc',
      ),
      check(
        'TERM_VALID',
        parcel.term_end === null || parcel.term_end > todayInVietnam(),
        'Còn thời hạn sử dụng đất',
        'Đã hết thời hạn sử dụng đất',
      ),
      check(
        'BUYER_VERIFIED',
        buyerVerified && buyerCanReceive,
        'Bên mua đã định danh và được nhận quyền sử dụng đất',
        'Bên mua chưa định danh hoặc không được nhận quyền sử dụng đất',
      ),
      check(
        'MORTGAGE_RELEASE',
        true,
        mortgage
          ? 'Đang thế chấp: ngân hàng phải cam kết giải chấp trước khi công chứng'
          : 'Không có thế chấp',
        '',
      ),
    ];
    return { eligible: checks.every((item) => item.passed), checks, warnings };
  }

  async create(principal: Principal, input: DealInput): Promise<{ id: string }> {
    const result = await this.eligibility(principal, input);
    if (!result.eligible)
      throw new DomainError('NOT_ELIGIBLE', 'Chưa đủ điều kiện lập giao dịch', {
        rule: result.checks.find((item) => !item.passed)?.rule ?? '',
      });
    if (BigInt(input.deposit) > BigInt(input.price))
      throw new DomainError('INVALID_INPUT', 'Tiền cọc không được lớn hơn giá');
    if (input.fundByDays >= input.notarizeByDays)
      throw new DomainError('INVALID_INPUT', 'Hạn nộp đủ tiền phải trước hạn công chứng');
    const buyer = await this.repository.partyByWallet(input.buyerWallet.toLowerCase());
    if (!buyer?.party_id || buyer.party_id === principal.partyId)
      throw new DomainError('INVALID_INPUT', 'Ví bên mua không thuộc một người khác đã định danh');
    const terms = await this.documents.evidence(principal, input.termsDocId);
    const now = await this.chain.now();
    const holders = await this.repository.currentHolders(input.parcelId);
    const mortgage = (await this.repository.openRestrictions(input.parcelId)).find(
      (restriction) => restriction.kind === 'MORTGAGE',
    );
    const id = await this.repository.createDraft(
      {
        parcel_id: input.parcelId,
        price: input.price,
        deposit: input.deposit,
        fund_by: secondsToDate(now + daysToSeconds(input.fundByDays)),
        notarize_by: secondsToDate(now + daysToSeconds(input.notarizeByDays)),
        terms_doc: terms.id,
        terms_hash: toBytes(terms.hash),
        buyer_form: 'SOLE',
        lender_org_id: mortgage?.mortgagee_org_id ?? null,
        created_by: principal.userId,
      },
      [
        { party_id: principal.partyId ?? '', role: 'SELLER' },
        { party_id: buyer.party_id, role: 'BUYER' },
        // Co-holders must agree on chain before any deposit (LandEscrow._requireCoHolderConsents).
        ...holders
          .filter((holder) => !holder.is_representative)
          .map((holder) => ({
            party_id: holder.party_id,
            role: 'CO_HOLDER' as const,
            must_consent: true,
          })),
      ],
    );
    await this.aml.screen(id);
    return { id };
  }

  async list(principal: Principal, query: { cursor?: string | undefined; limit: number }) {
    const rows = await this.repository.list(principal, decodeCursor(query.cursor), query.limit);
    const { items, nextCursor } = page(rows, query.limit, (row) => row.id);
    return {
      items: items.map((row) => ({
        id: row.id,
        state: row.state,
        landCode: row.land_code,
        price: row.price,
        fundBy: row.fund_by.toISOString(),
        notarizeBy: row.notarize_by.toISOString(),
        createdAt: row.created_at.toISOString(),
      })),
      nextCursor,
    };
  }

  async require(principal: Principal, id: string): Promise<Deal> {
    const deal = await this.repository.visibleDeal(principal, id);
    if (!deal) throw new DomainError('NOT_FOUND', 'Không có giao dịch này');
    return deal;
  }

  /** The tracking page answers: where is the money, who holds the land, what do I do next and by when. */
  async detail(principal: Principal, id: string, ip: string | undefined) {
    const deal = await this.require(principal, id);
    const [
      parties,
      parcel,
      holders,
      restrictions,
      locks,
      payouts,
      taxNotices,
      notarizations,
      registration,
      disputes,
      transitions,
    ] = await Promise.all([
      this.repository.parties(id),
      this.repository.parcel(deal.parcel_id),
      this.repository.currentHolders(deal.parcel_id),
      this.repository.openRestrictions(deal.parcel_id),
      this.repository.locks(id),
      this.repository.payouts(id),
      this.repository.taxNotices(id),
      this.repository.notarizations(id),
      this.repository.registration(id),
      this.repository.disputes(id),
      this.repository.transitions(id),
    ]);
    await this.audit.readPersonalData(principal, 'deals', id, 'Theo dõi giao dịch', ip);
    const held =
      deal.onchain_deal_id === null
        ? 0n
        : (
            await this.chain.client.readContract({
              address: this.chain.address('LandEscrow'),
              abi: landEscrowAbi,
              functionName: 'dealOf',
              args: [BigInt(deal.onchain_deal_id)],
            })
          ).held;
    const sides = new Set<DealSide>(
      parties.filter((party) => party.party_id === principal.partyId).map((party) => party.role),
    );
    const mortgage = restrictions.find((restriction) => restriction.kind === 'MORTGAGE');
    const isMortgagee =
      mortgage?.mortgagee_org_id !== undefined &&
      mortgage.mortgagee_org_id === principal.roles.get('BANK_OPS');
    const unpaid = (role: 'SELLER' | 'BUYER') =>
      taxNotices.some(
        (notice) =>
          notice.payer_role === role && BigInt(notice.amount) > 0n && notice.paid_at === null,
      );
    const steps = nextSteps({
      state: deal.state,
      now: secondsToDate(await this.chain.now()),
      fundBy: deal.fund_by,
      notarizeBy: deal.notarize_by,
      consentsLeft: parties.filter((party) => party.must_consent && party.consented_at === null)
        .length,
      hasMortgage: mortgage !== undefined,
      releaseCommitted: deal.release_tx !== null,
      sellerTaxDue: unpaid('SELLER'),
      buyerFeeDue: unpaid('BUYER'),
    });
    const actors = new Set<string>([
      ...sides,
      ...principal.roles.keys(),
      ...(isMortgagee ? ['MORTGAGEE'] : []),
    ]);
    // Rule 7: whoever submitted the dossier sees the approval as someone else's step, not a button.
    if (registration?.officer_id === principal.userId) actors.delete('LAND_APPROVER');
    return {
      id: deal.id,
      state: deal.state,
      onchainDealId: deal.onchain_deal_id,
      price: deal.price,
      deposit: deal.deposit,
      fundBy: deal.fund_by.toISOString(),
      notarizeBy: deal.notarize_by.toISOString(),
      termsDocId: deal.terms_doc,
      termsHash: deal.terms_hash ? bytesToHex(deal.terms_hash) : null,
      parcel: parcel && {
        id: parcel.id,
        landCode: parcel.land_code,
        areaM2: parcel.area_m2,
        landUseCode: parcel.land_use_code,
      },
      warnings: restrictions
        .filter((restriction) => WARNING_RESTRICTIONS.includes(restriction.kind))
        .map((restriction) => restriction.kind),
      myRoles: [...sides],
      parties: parties.map((party) => ({
        partyId: party.party_id,
        role: party.role,
        fullName: this.vault.openText(party.full_name_enc),
        mustConsent: party.must_consent,
        consentedAt: party.consented_at?.toISOString() ?? null,
      })),
      landHolders: holders.map((holder) => ({
        fullName: this.vault.openText(holder.full_name_enc),
        representative: holder.is_representative,
      })),
      money: {
        heldInEscrow: held.toString(),
        bankLocks: locks.map((lock) => ({
          id: lock.id,
          purpose: lock.purpose,
          amount: lock.amount,
          status: lock.status,
        })),
        payouts: payouts.map((payout) => ({
          beneficiary: payout.beneficiary,
          amount: payout.amount,
          status: payout.status,
        })),
        mortgagePayoff: deal.lender_payoff,
      },
      taxNotices: taxNotices.map((notice) => ({
        id: notice.id,
        obligation: notice.obligation,
        payerRole: notice.payer_role,
        amount: notice.amount,
        estimate: notice.estimate,
        exemptionReason: notice.exemption_reason,
        dueDate: notice.due_date,
        paidAt: notice.paid_at?.toISOString() ?? null,
        noticeNo: notice.notice_no,
        documentId: notice.document_id,
      })),
      notarizations: notarizations.map((item) => ({
        kind: item.kind,
        notarialNo: item.notarial_no,
        form: item.form,
        notarizedAt: item.notarized_at.toISOString(),
        onChain: item.tx_hash !== null,
        documentId: item.document_id,
      })),
      registration: registration && {
        id: registration.id,
        dossierNo: registration.dossier_no,
        result: registration.result,
        submittedAt: registration.submitted_at.toISOString(),
        cadastralEntryNo: registration.cadastral_entry_no,
        rejectReason: registration.reject_reason,
      },
      disputes: disputes.map((dispute) => ({
        id: dispute.id,
        openedAt: dispute.opened_at.toISOString(),
        outcome: dispute.outcome,
        closedAt: dispute.closed_at?.toISOString() ?? null,
      })),
      transitions: transitions.map((item) => ({
        from: item.from_state,
        to: item.to_state,
        at: item.at.toISOString(),
        txHash: item.tx_hash?.trim() ?? null,
      })),
      nextSteps: stepsFor(steps, actors),
      waitingFor: steps
        .filter((candidate) => !actors.has(candidate.actor))
        .map((candidate) => ({
          actor: candidate.actor,
          label: candidate.label,
          deadline: candidate.deadline,
        })),
    };
  }
}
