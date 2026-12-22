import { useState } from 'react';
import { api } from '../../../api/client.js';
import { useApiMutation } from '../../../api/queries.js';
import type { DealStep, DealView } from '../../../api/responses.js';
import { money } from '../../../copy/format.js';
import { OBLIGATION_LABEL } from '../../../copy/labels.js';
import { Alert } from '../../../ui/Alert.js';
import { Button } from '../../../ui/Button.js';
import { DocumentInput } from '../../../ui/DocumentInput.js';
import { Checkbox, Field, Select, TextInput } from '../../../ui/fields.js';
import { ErrorWithRetry } from '../../../ui/QueryState.js';
import { TxButton } from '../../../wallet/TxButton.js';

const isAmount = (value: string) => /^\d+$/.test(value);

function TextField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}) {
  return (
    <Field label={label} {...(hint && { hint })}>
      {(props) => (
        <TextInput
          {...props}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      )}
    </Field>
  );
}

function Notarize({ deal }: { deal: DealView }) {
  const [notarialNo, setNo] = useState('');
  const [form, setForm] = useState<'PAPER' | 'E_DIRECT' | 'E_ONLINE'>('PAPER');
  const [doc, setDoc] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <TextField label="Số công chứng" value={notarialNo} onChange={setNo} />
      <Field label="Hình thức">
        {(props) => (
          <Select
            {...props}
            value={form}
            onChange={(event) => {
              setForm(
                event.target.value === 'E_DIRECT'
                  ? 'E_DIRECT'
                  : event.target.value === 'E_ONLINE'
                    ? 'E_ONLINE'
                    : 'PAPER',
              );
            }}
          >
            <option value="PAPER">Công chứng giấy</option>
            <option value="E_DIRECT">Công chứng điện tử trực tiếp</option>
            <option value="E_ONLINE">Công chứng điện tử trực tuyến</option>
          </Select>
        )}
      </Field>
      <DocumentInput
        label="Hợp đồng chuyển nhượng đã công chứng"
        kind="NOTARIZED_CONTRACT"
        containsPersonalData
        onChange={setDoc}
      />
      <TxButton
        label="Ghi nhận đã công chứng"
        disabled={!doc || notarialNo === ''}
        summary={{
          what: `Xác nhận hợp đồng số ${notarialNo} đã được công chứng`,
          consequence:
            'Giao dịch chuyển sang bước thuế; hợp đồng chỉ hủy được bằng văn bản công chứng hủy.',
          reversible: false,
        }}
        prepare={() =>
          api('POST /deals/:id/notarization', {
            params: { id: deal.id },
            body: { notarialNo, form, documentId: doc ?? '' },
          })
        }
      />
    </div>
  );
}

function NotarialCancellation({ deal }: { deal: DealView }) {
  const [notarialNo, setNo] = useState('');
  const [share, setShare] = useState('0');
  const [doc, setDoc] = useState<string | null>(null);
  const valid = isAmount(share) && BigInt(share) <= BigInt(deal.deposit);
  return (
    <div className="space-y-3">
      <TextField label="Số công chứng văn bản hủy" value={notarialNo} onChange={setNo} />
      <TextField
        label="Phần tiền cọc trả bên bán theo văn bản hủy (đồng)"
        hint={`Tối đa ${money(deal.deposit)}`}
        value={share}
        onChange={setShare}
      />
      <DocumentInput
        label="Văn bản hủy hợp đồng đã công chứng"
        kind="NOTARIAL_CANCELLATION"
        containsPersonalData
        onChange={setDoc}
      />
      <TxButton
        label="Ghi nhận hủy hợp đồng"
        variant="danger"
        disabled={!doc || notarialNo === '' || !valid}
        summary={{
          what: 'Ghi nhận hợp đồng đã bị hủy theo văn bản công chứng',
          amount: valid ? `Bên bán nhận ${money(share)}, phần còn lại trả bên mua` : undefined,
          consequence: 'Giao dịch kết thúc và tiền được trả lại ngay.',
          reversible: false,
        }}
        prepare={() =>
          api('POST /deals/:id/notarial-cancellation', {
            params: { id: deal.id },
            body: { notarialNo, documentId: doc ?? '', sellerShare: share },
          })
        }
      />
    </div>
  );
}

function TaxNotice({ deal }: { deal: DealView }) {
  const declare = useApiMutation('POST /deals/:id/tax-notices');
  if (deal.taxNotices.length === 0) {
    return (
      <div className="space-y-3">
        <Button
          busy={declare.isPending}
          onClick={() => {
            declare.mutate({ params: { id: deal.id }, body: { action: 'DECLARE' } });
          }}
        >
          Gửi tờ khai để cơ quan thuế ra thông báo
        </Button>
        {declare.data?.estimate && (
          <Alert tone="info" title="Số ước tính, chưa phải số phải nộp">
            Thuế thu nhập cá nhân khoảng {money(declare.data.estimate.sellerTax)}, lệ phí trước bạ
            khoảng {money(declare.data.estimate.buyerFee)}. Số phải nộp là số trong thông báo thuế.
          </Alert>
        )}
        {declare.isSuccess && <p role="status">Đang chờ thông báo thuế; trang tự cập nhật.</p>}
        {declare.isError && <ErrorWithRetry error={declare.error} />}
      </div>
    );
  }
  const lines = deal.taxNotices
    .map(
      (notice) =>
        `${OBLIGATION_LABEL[notice.obligation] ?? notice.obligation}: ${money(notice.amount)}`,
    )
    .join('; ');
  return (
    <TxButton
      label="Xác nhận thông báo thuế"
      summary={{
        what: `Xác nhận thông báo thuế số ${deal.taxNotices[0]?.noticeNo ?? ''}`,
        amount: lines,
        consequence: 'Hai bên nộp đúng các số này từ tiền đã phong tỏa.',
        reversible: false,
      }}
      prepare={() =>
        api('POST /deals/:id/tax-notices', { params: { id: deal.id }, body: { action: 'ATTEST' } })
      }
    />
  );
}

function SubmitRegistration({ deal }: { deal: DealView }) {
  const [dossierNo, setDossier] = useState('');
  const [serial, setSerial] = useState('');
  const [registryNo, setRegistry] = useState('');
  const [issuedOn, setIssued] = useState('');
  return (
    <div className="space-y-3">
      <TextField label="Số hồ sơ đăng ký biến động" value={dossierNo} onChange={setDossier} />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Số phát hành Giấy chứng nhận mới" value={serial} onChange={setSerial} />
        <TextField label="Số vào sổ" value={registryNo} onChange={setRegistry} />
        <Field label="Ngày cấp">
          {(props) => (
            <TextInput
              {...props}
              type="date"
              value={issuedOn}
              onChange={(event) => {
                setIssued(event.target.value);
              }}
            />
          )}
        </Field>
      </div>
      <TxButton
        label="Trình kết quả đăng ký"
        disabled={[dossierNo, serial, registryNo, issuedOn].includes('')}
        summary={{
          what: `Trình hồ sơ ${dossierNo} cho người ký duyệt`,
          consequence: 'Người ký duyệt (không phải bạn) sẽ ký sang tên và chi trả cùng lúc.',
          reversible: true,
        }}
        prepare={() =>
          api('POST /deals/:id/registration', {
            params: { id: deal.id },
            body: { dossierNo, certificate: { serial, registryNo, issuedOn } },
          })
        }
      />
    </div>
  );
}

function RejectRegistration({ registrationId }: { registrationId: string }) {
  const [reason, setReason] = useState('');
  const [doc, setDoc] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <TextField label="Lý do từ chối" value={reason} onChange={setReason} />
      <DocumentInput label="Văn bản trả lời" kind="REJECTION_REASON" onChange={setDoc} />
      <TxButton
        label="Từ chối hồ sơ và hoàn tiền"
        variant="danger"
        disabled={!doc || reason === ''}
        summary={{
          what: 'Từ chối đăng ký sang tên',
          consequence:
            'Giao dịch kết thúc, tiền trong ký quỹ trả lại bên mua, đất giữ nguyên người đứng tên.',
          reversible: false,
        }}
        prepare={() =>
          api('POST /registrations/:id/reject', {
            params: { id: registrationId },
            body: { reason, reasonDocId: doc ?? '' },
          })
        }
      />
    </div>
  );
}

function MortgageRelease({ deal }: { deal: DealView }) {
  const [payoff, setPayoff] = useState('');
  const [doc, setDoc] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <TextField
        label="Số nợ cần thu khi sang tên (đồng)"
        hint={`Không quá giá bán ${money(deal.price)}`}
        value={payoff}
        onChange={setPayoff}
      />
      <DocumentInput label="Văn bản cam kết giải chấp" kind="MORTGAGE_RELEASE" onChange={setDoc} />
      <TxButton
        label="Cam kết giải chấp"
        disabled={!doc || !isAmount(payoff)}
        summary={{
          what: 'Cam kết giải chấp khi nhận đủ số nợ',
          amount: isAmount(payoff) ? money(payoff) : undefined,
          consequence: 'Khi sang tên, ngân hàng nhận số này trước, bên bán nhận phần còn lại.',
          reversible: false,
        }}
        prepare={() =>
          api('POST /deals/:id/mortgage-release', {
            params: { id: deal.id },
            body: { payoff, releaseDocId: doc ?? '' },
          })
        }
      />
    </div>
  );
}

function Ruling({ deal }: { deal: DealView }) {
  const dispute = deal.disputes.find((item) => item.closedAt === null);
  const [resume, setResume] = useState(true);
  const [share, setShare] = useState('0');
  const [doc, setDoc] = useState<string | null>(null);
  if (!dispute) return null;
  return (
    <div className="space-y-3">
      <Checkbox
        label="Cho giao dịch tiếp tục từ bước trước khi tranh chấp"
        checked={resume}
        onChange={(event) => {
          setResume(event.target.checked);
        }}
      />
      {!resume && (
        <TextField label="Phần tiền trả bên bán (đồng)" value={share} onChange={setShare} />
      )}
      <DocumentInput label="Phán quyết" kind="RULING" containsPersonalData onChange={setDoc} />
      <TxButton
        label="Ghi nhận phán quyết"
        disabled={!doc || (!resume && !isAmount(share))}
        summary={{
          what: resume ? 'Cho giao dịch tiếp tục' : 'Kết thúc giao dịch và chia tiền',
          amount: resume
            ? undefined
            : `Bên bán nhận ${isAmount(share) ? money(share) : '—'}, phần còn lại trả bên mua`,
          consequence: resume
            ? 'Các bên làm tiếp bước đang dở.'
            : 'Tiền được trả ngay theo phán quyết.',
          reversible: false,
        }}
        prepare={() =>
          api('POST /disputes/:id/ruling', {
            params: { id: dispute.id },
            body: { resume, sellerShare: resume ? '0' : share, rulingDocId: doc ?? '' },
          })
        }
      />
    </div>
  );
}

/** One step a notary, tax officer, land officer, approver, lender or arbiter can take now. */
export function StaffAction({ deal, step }: { deal: DealView; step: DealStep }) {
  switch (step.action) {
    case 'NOTARIZE':
      return <Notarize deal={deal} />;
    case 'NOTARIAL_CANCELLATION':
      return <NotarialCancellation deal={deal} />;
    case 'TAX_NOTICE':
      return <TaxNotice deal={deal} />;
    case 'SUBMIT_REGISTRATION':
      return <SubmitRegistration deal={deal} />;
    case 'APPROVE_REGISTRATION':
      return (
        deal.registration && (
          <TxButton
            label="Ký duyệt: sang tên và chi trả"
            summary={{
              what: `Duyệt hồ sơ ${deal.registration.dossierNo}`,
              amount: money(deal.money.heldInEscrow),
              consequence:
                'Cùng một lần: đất sang tên bên mua, tiền chuyển cho bên bán, ngân hàng và ngân sách.',
              reversible: false,
            }}
            prepare={() =>
              api('POST /registrations/:id/approve', {
                params: { id: deal.registration?.id ?? '' },
              })
            }
          />
        )
      );
    case 'REJECT_REGISTRATION':
      return deal.registration && <RejectRegistration registrationId={deal.registration.id} />;
    case 'MORTGAGE_RELEASE':
      return <MortgageRelease deal={deal} />;
    case 'RULING':
      return <Ruling deal={deal} />;
    default:
      return null;
  }
}
