import type { DealStep, DealView } from '../../../api/responses.js';
import { money } from '../../../copy/format.js';
import { OBLIGATION_LABEL, RESTRICTION_LABEL } from '../../../copy/labels.js';
import { Checkbox, Field, TextInput } from '../../../ui/fields.js';
import { TxButton } from '../../../wallet/TxButton.js';
import { DocumentInput } from '../../../ui/DocumentInput.js';
import { api } from '../../../api/client.js';
import { useState } from 'react';
import { approvalAmount, myNotice } from '../amounts.js';
import { LockFunds } from './LockFunds.js';
import { dealTx } from './prepare.js';

type Side = 'SELLER' | 'BUYER';

const sideOf = (step: DealStep): Side => (step.actor === 'SELLER' ? 'SELLER' : 'BUYER');

function PlaceDeposit({ deal }: { deal: DealView }) {
  const [read, setRead] = useState(deal.warnings.length === 0);
  return (
    <div className="space-y-3">
      {deal.warnings.length > 0 && (
        <Checkbox
          label={`Tôi đã đọc và hiểu: thửa đất ${deal.warnings.map((kind) => RESTRICTION_LABEL[kind].toLowerCase()).join(', ')}.`}
          checked={read}
          onChange={(event) => {
            setRead(event.target.checked);
          }}
        />
      )}
      <TxButton
        label={`Đặt cọc ${money(deal.deposit)}`}
        disabled={!read}
        summary={{
          what: 'Chuyển tiền cọc vào hệ thống ký quỹ',
          amount: money(deal.deposit),
          consequence:
            'Nếu bạn không nộp đủ tiền đúng hạn, tiền cọc thuộc bên bán. Nếu bên bán không công chứng đúng hạn, bạn được nhận lại.',
          reversible: true,
        }}
        prepare={dealTx(deal.id, {
          action: 'PLACE_DEPOSIT',
          ...(deal.warnings.length > 0 && { warningsAcknowledged: true }),
        })}
      />
    </div>
  );
}

function VoteCancel({ deal }: { deal: DealView }) {
  const [share, setShare] = useState('0');
  const valid = /^\d+$/.test(share) && BigInt(share) <= BigInt(deal.deposit);
  return (
    <div className="space-y-3">
      <Field
        label="Phần tiền cọc trả cho bên bán (đồng)"
        hint={`Từ 0 đến ${money(deal.deposit)}. Giao dịch chỉ hủy khi hai bên đề nghị cùng một mức.`}
        error={valid ? undefined : 'Số tiền không hợp lệ'}
      >
        {(props) => (
          <TextInput
            {...props}
            inputMode="numeric"
            value={share}
            onChange={(event) => {
              setShare(event.target.value);
            }}
          />
        )}
      </Field>
      <TxButton
        label="Đề nghị hủy theo thỏa thuận"
        variant="secondary"
        disabled={!valid}
        summary={{
          what: 'Đề nghị hủy giao dịch',
          amount: `Bên bán nhận ${valid ? money(share) : '—'} tiền cọc, phần còn lại trả bên mua`,
          consequence:
            'Khi bên kia đề nghị cùng mức, tiền được trả theo mức đó và thửa đất được mở khóa.',
          reversible: false,
        }}
        prepare={dealTx(deal.id, { action: 'VOTE_CANCEL', sellerShare: share })}
      />
    </div>
  );
}

function OpenDispute({ deal }: { deal: DealView }) {
  const [claim, setClaim] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <DocumentInput
        label="Đơn tranh chấp"
        kind="DISPUTE_CLAIM"
        containsPersonalData
        onChange={setClaim}
      />
      <TxButton
        label="Mở tranh chấp"
        variant="danger"
        disabled={!claim}
        summary={{
          what: 'Đưa giao dịch ra trọng tài hoặc tòa án',
          consequence: 'Mọi bước dừng lại; tiền giữ nguyên trong ký quỹ cho đến khi có phán quyết.',
          reversible: false,
        }}
        prepare={() =>
          api('POST /deals/:id/disputes', {
            params: { id: deal.id },
            body: { claimDocId: claim ?? '' },
          })
        }
      />
    </div>
  );
}

/** One step a seller, buyer or co-holder can take now; returns null for steps that belong to staff. */
export function CitizenAction({ deal, step }: { deal: DealView; step: DealStep }) {
  const side = sideOf(step);
  switch (step.action) {
    case 'CREATE':
      return (
        <TxButton
          label="Ký tạo giao dịch"
          summary={{
            what: 'Tạo giao dịch trên hệ thống ký quỹ',
            amount: `Giá ${money(deal.price)}, cọc ${money(deal.deposit)}`,
            consequence: 'Thửa đất được giữ cho giao dịch này; bên mua bắt đầu đặt cọc được.',
            reversible: true,
          }}
          prepare={dealTx(deal.id, { action: 'CREATE' })}
        />
      );
    case 'CONSENT':
      return (
        <TxButton
          label="Đồng ý bán"
          summary={{
            what: 'Đồng ý bán thửa đất bạn cùng đứng tên',
            amount: money(deal.price),
            consequence: 'Khi mọi người cùng đứng tên đồng ý, bên mua mới đặt cọc được.',
            reversible: false,
          }}
          prepare={dealTx(deal.id, { action: 'CONSENT' })}
        />
      );
    case 'LOCK_FUNDS':
      return <LockFunds deal={deal} side={side} />;
    case 'APPROVE_FUNDS': {
      const amount = approvalAmount(deal, side);
      return (
        <TxButton
          label="Cho phép ký quỹ nhận tiền"
          summary={{
            what: 'Cho phép hệ thống ký quỹ nhận số tiền ngân hàng đã phong tỏa',
            amount: money(amount),
            consequence: 'Tiền chỉ rời tài khoản ở các bước nộp tiền tiếp theo.',
            reversible: true,
          }}
          prepare={dealTx(deal.id, { action: 'APPROVE_FUNDS', amount: amount.toString() })}
        />
      );
    }
    case 'PLACE_DEPOSIT':
      return <PlaceDeposit deal={deal} />;
    case 'FUND_BALANCE': {
      const rest = BigInt(deal.price) - BigInt(deal.deposit);
      return (
        <TxButton
          label={`Nộp đủ phần còn lại ${money(rest)}`}
          summary={{
            what: 'Nộp phần tiền còn lại vào ký quỹ',
            amount: money(rest),
            consequence: 'Tiền được giữ đến khi sang tên; không chuyển cho bên bán trước.',
            reversible: true,
          }}
          prepare={dealTx(deal.id, { action: 'FUND_BALANCE' })}
        />
      );
    }
    case 'PAY_OBLIGATION': {
      const notice = myNotice(deal, side);
      const label = OBLIGATION_LABEL[notice?.obligation ?? ''] ?? 'nghĩa vụ tài chính';
      return (
        <TxButton
          label={`Nộp ${label.toLowerCase()}`}
          summary={{
            what: `Nộp ${label.toLowerCase()} theo thông báo ${notice?.noticeNo ?? ''}`,
            amount: money(notice?.amount ?? '0'),
            consequence: 'Tiền chuyển vào ngân sách nhà nước qua ngân hàng.',
            reversible: false,
          }}
          prepare={dealTx(deal.id, { action: 'PAY_OBLIGATION' })}
        />
      );
    }
    case 'WITHDRAW':
      return (
        <TxButton
          label="Rút lại"
          variant="danger"
          summary={{
            what: 'Rút lại giao dịch trước khi có tiền cọc',
            consequence: 'Giao dịch kết thúc, thửa đất được mở khóa.',
            reversible: false,
          }}
          prepare={dealTx(deal.id, { action: 'WITHDRAW' })}
        />
      );
    case 'CLAIM_TIMEOUT':
      return (
        <TxButton
          label="Kết thúc vì bên kia quá hạn"
          variant="secondary"
          summary={{
            what: 'Yêu cầu kết thúc giao dịch vì đã quá hạn',
            consequence: 'Tiền được trả theo luật đã thỏa thuận: ai trễ hạn thì chịu mất cọc.',
            reversible: false,
          }}
          prepare={dealTx(deal.id, { action: 'CLAIM_TIMEOUT' })}
        />
      );
    case 'VOTE_CANCEL':
      return <VoteCancel deal={deal} />;
    case 'DISPUTE':
      return <OpenDispute deal={deal} />;
    default:
      return null;
  }
}
