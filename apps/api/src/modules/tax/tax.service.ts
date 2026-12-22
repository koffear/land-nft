import { DomainError, applyRate } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { bytesToHex } from 'viem';
import { ChainService } from '../../core/chain.service.js';
import type { Principal } from '../../core/request.js';
import { WalletDirectory } from '../../core/wallet-directory.js';
import { TAX_AUTHORITY, type TaxAuthority } from '../../gateways/ports.js';
import { DealsService } from '../deals/deals.service.js';
import { DocumentsService } from '../documents/documents.service.js';
import {
  type LegalRule,
  LegalRuleService,
  todayInVietnam,
} from '../legal-rules/legal-rules.service.js';
import { TaxRepository } from './tax.repository.js';

const SELLER_RULE = 'PIT_LAND_TRANSFER';
const BUYER_RULE = 'REGISTRATION_FEE';
/** declarationId carries who declared, so the notice that comes back later is filed under them. */
const SEPARATOR = '.';

export interface TaxNoticeEvent {
  declarationId: string;
  noticeNo: string;
  issuedAt: string;
  dueDate: string;
  notices: {
    obligation: 'PIT' | 'REGISTRATION_FEE';
    payerRole: 'SELLER' | 'BUYER';
    ruleCode: string;
    amount: string;
    exemptionReason: string | null;
  }[];
}

@Injectable()
export class TaxService {
  constructor(
    @Inject(TaxRepository) private readonly repository: TaxRepository,
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(LegalRuleService) private readonly rules: LegalRuleService,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(WalletDirectory) private readonly wallets: WalletDirectory,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(TAX_AUTHORITY) private readonly taxAuthority: TaxAuthority,
  ) {}

  private async rulesToday(): Promise<{ seller: LegalRule; buyer: LegalRule }> {
    const today = todayInVietnam();
    return {
      seller: await this.rules.resolve(SELLER_RULE, today),
      buyer: await this.rules.resolve(BUYER_RULE, today),
    };
  }

  async handle(
    principal: Principal,
    dealId: string,
    body: {
      action: 'DECLARE' | 'ATTEST';
      exemptions?: { seller?: string | undefined; buyer?: string | undefined } | undefined;
    },
  ) {
    const deal = await this.deals.require(principal, dealId);
    if (deal.state !== 'NOTARIZED' || deal.onchain_deal_id === null)
      throw new DomainError('INVALID_STATE', 'Chỉ ra thông báo thuế sau khi công chứng');
    const { wallet, organizationId } = await this.wallets.staff(principal, 'TAX_OFFICER');
    if (body.action === 'DECLARE') {
      const rules = await this.rulesToday();
      const price = BigInt(deal.price);
      const { noticeNo } = await this.taxAuthority.declare({
        declarationId: [dealId, principal.userId, organizationId].join(SEPARATOR),
        price,
        rules: {
          seller: { code: rules.seller.code, rate: LegalRuleService.text(rules.seller, 'rate') },
          buyer: { code: rules.buyer.code, rate: LegalRuleService.text(rules.buyer, 'rate') },
        },
        exemptions: {
          ...(body.exemptions?.seller && { seller: body.exemptions.seller }),
          ...(body.exemptions?.buyer && { buyer: body.exemptions.buyer }),
        },
      });
      // Shown as an estimate only: the amounts that count are those on the notice (rule 5).
      return {
        noticeNo,
        estimate: {
          sellerTax: applyRate(price, LegalRuleService.text(rules.seller, 'rate')).toString(),
          buyerFee: applyRate(price, LegalRuleService.text(rules.buyer, 'rate')).toString(),
          isEstimate: true,
        },
      };
    }
    const notices = await this.repository.notices(dealId);
    const pit = notices.find((notice) => notice.obligation === 'PIT');
    const fee = notices.find((notice) => notice.obligation === 'REGISTRATION_FEE');
    if (!pit || !fee)
      throw new DomainError('INVALID_STATE', 'Chưa nhận được thông báo thuế từ cơ quan thuế');
    await this.chain.requireRole('LandEscrow', 'TAX_ROLE', wallet);
    return {
      txRequest: await this.chain.prepare(
        'LandEscrow',
        'attestTaxNotice',
        [
          BigInt(deal.onchain_deal_id),
          BigInt(pit.amount),
          BigInt(fee.amount),
          bytesToHex(pit.content_hash),
        ],
        wallet,
      ),
    };
  }

  /** The tax office's notice, kept as the evidence document whose hash goes on chain. */
  async receive(event: TaxNoticeEvent): Promise<void> {
    const [dealId, userId, organizationId] = event.declarationId.split(SEPARATOR);
    if (!dealId || !userId || !organizationId)
      throw new DomainError('INVALID_INPUT', 'Mã tờ khai không đúng định dạng');
    const deal = await this.repository.dealPrice(dealId);
    if (!deal) throw new DomainError('NOT_FOUND', 'Không có giao dịch của tờ khai này');
    if (await this.repository.hasNotices(dealId)) return;
    const rules = await this.rulesToday();
    const document = await this.documents.store(
      userId,
      'TAX_NOTICE',
      Buffer.from(JSON.stringify(event), 'utf8'),
      'application/json',
      false,
    );
    await this.repository.insertNotices(
      event.notices.map((line) => {
        const rule = line.payerRole === 'SELLER' ? rules.seller : rules.buyer;
        return {
          deal_id: dealId,
          tax_org_id: organizationId,
          obligation: line.obligation,
          payer_role: line.payerRole,
          estimate: applyRate(BigInt(deal.price), LegalRuleService.text(rule, 'rate')).toString(),
          amount: line.amount,
          exemption_reason: line.exemptionReason,
          rule_id: rule.id,
          notice_no: event.noticeNo,
          document_id: document.id,
          due_date: event.dueDate,
        };
      }),
    );
  }
}
