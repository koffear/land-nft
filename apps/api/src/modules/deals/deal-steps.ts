import type { DealState, RoleCode } from '@land/domain';

export type DealSide = 'SELLER' | 'BUYER' | 'CO_HOLDER' | 'CO_BUYER';
type Actor =
  | DealSide
  | 'MORTGAGEE'
  | Extract<RoleCode, 'NOTARY' | 'TAX_OFFICER' | 'LAND_OFFICER' | 'LAND_APPROVER' | 'ARBITER'>;

export interface DealFacts {
  state: DealState;
  now: Date;
  fundBy: Date;
  notarizeBy: Date;
  consentsLeft: number;
  hasMortgage: boolean;
  releaseCommitted: boolean;
  sellerTaxDue: boolean;
  buyerFeeDue: boolean;
}

export interface Step {
  action: string;
  actor: Actor;
  label: string;
  deadline: string | null;
}

const step = (actor: Actor, action: string, label: string, deadline: Date | null = null): Step => ({
  actor,
  action,
  label,
  deadline: deadline?.toISOString() ?? null,
});

/** Either side may leave by mutual agreement or, past a deadline, by claiming it (prompt 6.4). */
function exits(facts: DealFacts, deadline: Date): Step[] {
  const out: Step[] = [];
  for (const side of ['SELLER', 'BUYER'] as const) {
    out.push(step(side, 'VOTE_CANCEL', 'Đề nghị hủy theo thỏa thuận và mức chia tiền cọc'));
    if (facts.now >= deadline)
      out.push(
        step(
          side,
          'CLAIM_TIMEOUT',
          'Đã quá hạn: yêu cầu kết thúc giao dịch và nhận tiền theo luật chơi',
        ),
      );
  }
  return out;
}

const disputes = (): Step[] => [
  step('SELLER', 'DISPUTE', 'Mở tranh chấp'),
  step('BUYER', 'DISPUTE', 'Mở tranh chấp'),
];

/** Every step anyone can take now; the caller keeps the ones the viewer can do (prompt 11.1). */
export function nextSteps(facts: DealFacts): Step[] {
  switch (facts.state) {
    case 'DRAFT':
      return [step('SELLER', 'CREATE', 'Ký tạo giao dịch trên hệ thống ký quỹ')];
    case 'CREATED':
      if (facts.consentsLeft > 0) {
        return [
          step('CO_HOLDER', 'CONSENT', 'Đồng ý bán thửa đất cùng đứng tên'),
          step('SELLER', 'WITHDRAW', 'Rút lại đề nghị bán'),
          step('BUYER', 'WITHDRAW', 'Rút lại'),
        ];
      }
      return [
        step('BUYER', 'LOCK_FUNDS', 'Yêu cầu ngân hàng phong tỏa tiền cọc', facts.fundBy),
        step(
          'BUYER',
          'APPROVE_FUNDS',
          'Cho phép hệ thống ký quỹ nhận số tiền đã phong tỏa',
          facts.fundBy,
        ),
        step('BUYER', 'PLACE_DEPOSIT', 'Đặt cọc', facts.fundBy),
        step('SELLER', 'WITHDRAW', 'Rút lại đề nghị bán'),
        step('BUYER', 'WITHDRAW', 'Rút lại'),
      ];
    case 'DEPOSITED':
      return [
        step('BUYER', 'LOCK_FUNDS', 'Yêu cầu ngân hàng phong tỏa phần tiền còn lại', facts.fundBy),
        step(
          'BUYER',
          'APPROVE_FUNDS',
          'Cho phép hệ thống ký quỹ nhận phần tiền còn lại',
          facts.fundBy,
        ),
        step('BUYER', 'FUND_BALANCE', 'Nộp đủ tiền vào ký quỹ', facts.fundBy),
        ...(facts.hasMortgage && !facts.releaseCommitted
          ? [step('MORTGAGEE', 'MORTGAGE_RELEASE', 'Cam kết giải chấp và số nợ cần thu')]
          : []),
        ...exits(facts, facts.fundBy),
        ...disputes(),
      ];
    case 'FUNDED':
      return [
        ...(facts.hasMortgage && !facts.releaseCommitted
          ? [step('MORTGAGEE', 'MORTGAGE_RELEASE', 'Cam kết giải chấp và số nợ cần thu')]
          : []),
        step('NOTARY', 'NOTARIZE', 'Công chứng hợp đồng chuyển nhượng', facts.notarizeBy),
        ...exits(facts, facts.notarizeBy),
        ...disputes(),
      ];
    case 'NOTARIZED':
      return [
        step('TAX_OFFICER', 'TAX_NOTICE', 'Ra thông báo thuế, lệ phí'),
        step('NOTARY', 'NOTARIAL_CANCELLATION', 'Công chứng việc hủy hợp đồng'),
        ...disputes(),
      ];
    case 'TAX_NOTICED':
      return [
        ...(facts.sellerTaxDue
          ? [
              step('SELLER', 'LOCK_FUNDS', 'Yêu cầu ngân hàng phong tỏa tiền thuế'),
              step('SELLER', 'APPROVE_FUNDS', 'Cho phép hệ thống ký quỹ nhận tiền thuế'),
              step('SELLER', 'PAY_OBLIGATION', 'Nộp thuế thu nhập cá nhân'),
            ]
          : []),
        // The fee is known only from the notice, so the buyer locks it now, not with the price.
        ...(facts.buyerFeeDue
          ? [
              step('BUYER', 'LOCK_FUNDS', 'Yêu cầu ngân hàng phong tỏa tiền lệ phí trước bạ'),
              step('BUYER', 'APPROVE_FUNDS', 'Cho phép hệ thống ký quỹ nhận tiền lệ phí'),
              step('BUYER', 'PAY_OBLIGATION', 'Nộp lệ phí trước bạ'),
            ]
          : []),
        step('NOTARY', 'NOTARIAL_CANCELLATION', 'Công chứng việc hủy hợp đồng'),
        ...disputes(),
      ];
    case 'TAX_PAID':
      return [
        step('LAND_OFFICER', 'SUBMIT_REGISTRATION', 'Trình kết quả đăng ký biến động'),
        step('NOTARY', 'NOTARIAL_CANCELLATION', 'Công chứng việc hủy hợp đồng'),
        ...disputes(),
      ];
    case 'REGISTERING':
      return [
        step('LAND_APPROVER', 'APPROVE_REGISTRATION', 'Ký duyệt: sang tên và chi trả cùng lúc'),
        step('LAND_APPROVER', 'REJECT_REGISTRATION', 'Từ chối hồ sơ và hoàn tiền'),
      ];
    case 'DISPUTED':
      return [step('ARBITER', 'RULING', 'Ra phán quyết: tiếp tục hoặc chia tiền')];
    case 'SETTLED':
    case 'REFUNDED':
      return [];
  }
}

export function stepsFor(steps: readonly Step[], actors: ReadonlySet<string>): Step[] {
  return steps.filter((candidate) => actors.has(candidate.actor));
}
