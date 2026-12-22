import { RESTRICTION_KINDS } from '@land/domain';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useApiQuery } from '../../api/queries.js';
import type { ParcelRecord } from '../../api/responses.js';
import { Guard } from '../../app/Guard.js';
import { formatDateTime, money } from '../../copy/format.js';
import { RESTRICTION_LABEL } from '../../copy/labels.js';
import { Button } from '../../ui/Button.js';
import { DocumentInput } from '../../ui/DocumentInput.js';
import { Field, Select, TextInput } from '../../ui/fields.js';
import { PageHeader, Section } from '../../ui/layout.js';
import { QueryState } from '../../ui/QueryState.js';
import { StatusBadge } from '../../ui/StatusBadge.js';
import { TxButton } from '../../wallet/TxButton.js';

type ImposableKind = Exclude<(typeof RESTRICTION_KINDS)[number], 'MORTGAGE'>;
const IMPOSABLE = RESTRICTION_KINDS.filter((kind): kind is ImposableKind => kind !== 'MORTGAGE');

function Lift({ restriction }: { restriction: ParcelRecord['restrictions'][number] }) {
  const [doc, setDoc] = useState<string | null>(null);
  const mortgage = restriction.kind === 'MORTGAGE';
  return (
    <div className="space-y-2">
      <DocumentInput
        label={mortgage ? 'Văn bản xóa thế chấp' : 'Quyết định gỡ bỏ'}
        kind="RESTRICTION_DECISION"
        onChange={setDoc}
      />
      <TxButton
        label={mortgage ? 'Xóa đăng ký thế chấp' : 'Gỡ bỏ hạn chế'}
        variant="secondary"
        disabled={!doc}
        summary={{
          what: `${mortgage ? 'Xóa thế chấp' : 'Gỡ'} ${RESTRICTION_LABEL[restriction.kind].toLowerCase()} theo văn bản ${restriction.basisNo}`,
          consequence: 'Thửa đất không còn bị hạn chế này.',
          reversible: false,
        }}
        prepare={() =>
          mortgage
            ? api('POST /mortgages/:id/release', {
                params: { id: restriction.id },
                body: { liftDocId: doc ?? '' },
              })
            : api('POST /restrictions/:id/lift', {
                params: { id: restriction.id },
                body: { liftDocId: doc ?? '' },
              })
        }
      />
    </div>
  );
}

function Impose({ parcel }: { parcel: ParcelRecord }) {
  const [kind, setKind] = useState<ImposableKind>('SEIZURE');
  const [basisNo, setBasisNo] = useState('');
  const [doc, setDoc] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <Field label="Loại hạn chế">
        {(props) => (
          <Select
            {...props}
            value={kind}
            onChange={(event) => {
              setKind(IMPOSABLE.find((item) => item === event.target.value) ?? 'SEIZURE');
            }}
          >
            {IMPOSABLE.map((item) => (
              <option key={item} value={item}>
                {RESTRICTION_LABEL[item]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Số văn bản căn cứ">
        {(props) => (
          <TextInput
            {...props}
            value={basisNo}
            onChange={(event) => {
              setBasisNo(event.target.value);
            }}
          />
        )}
      </Field>
      <DocumentInput label="Văn bản căn cứ" kind="RESTRICTION_DECISION" onChange={setDoc} />
      <TxButton
        label="Ghi nhận hạn chế"
        variant="danger"
        disabled={!doc || basisNo === ''}
        summary={{
          what: `${RESTRICTION_LABEL[kind]} thửa ${parcel.landCode}`,
          consequence:
            'Nếu là hạn chế chặn giao dịch, mọi giao dịch đang chạy sẽ không thể sang tên.',
          reversible: true,
        }}
        prepare={() =>
          api('POST /parcels/:id/restrictions', {
            params: { id: parcel.id },
            body: { kind, basisNo, basisDocId: doc ?? '' },
          })
        }
      />
    </div>
  );
}

function Mortgage({ parcel }: { parcel: ParcelRecord }) {
  const banks = useApiQuery('GET /banks');
  const [lender, setLender] = useState('');
  const [amount, setAmount] = useState('');
  const [basisNo, setBasisNo] = useState('');
  const [doc, setDoc] = useState<string | null>(null);
  return (
    <QueryState
      query={banks}
      isEmpty={(items) => items.length === 0}
      empty="Chưa có ngân hàng nào tham gia."
    >
      {(items) => {
        const lenderId = lender || (items[0]?.id ?? '');
        return (
          <div className="space-y-3">
            <Field label="Ngân hàng nhận thế chấp">
              {(props) => (
                <Select
                  {...props}
                  value={lenderId}
                  onChange={(event) => {
                    setLender(event.target.value);
                  }}
                >
                  {items.map((bank) => (
                    <option key={bank.id} value={bank.id}>
                      {bank.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field
              label="Số tiền bảo đảm (đồng)"
              hint={/^\d+$/.test(amount) ? money(amount) : 'Nhập số đồng'}
            >
              {(props) => (
                <TextInput
                  {...props}
                  inputMode="numeric"
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                  }}
                />
              )}
            </Field>
            <Field label="Số hợp đồng thế chấp">
              {(props) => (
                <TextInput
                  {...props}
                  value={basisNo}
                  onChange={(event) => {
                    setBasisNo(event.target.value);
                  }}
                />
              )}
            </Field>
            <DocumentInput
              label="Hợp đồng thế chấp"
              kind="RESTRICTION_DECISION"
              containsPersonalData
              onChange={setDoc}
            />
            <TxButton
              label="Đăng ký thế chấp"
              disabled={!doc || basisNo === '' || !/^[1-9]\d*$/.test(amount)}
              summary={{
                what: `Đăng ký thế chấp thửa ${parcel.landCode}`,
                amount: /^\d+$/.test(amount) ? money(amount) : undefined,
                consequence: 'Khi bán, ngân hàng nhận trước số nợ đã cam kết giải chấp.',
                reversible: true,
              }}
              prepare={() =>
                api('POST /parcels/:id/mortgages', {
                  params: { id: parcel.id },
                  body: {
                    lenderOrgId: lenderId,
                    securedAmount: amount,
                    basisNo,
                    basisDocId: doc ?? '',
                  },
                })
              }
            />
          </div>
        );
      }}
    </QueryState>
  );
}

function ParcelRestrictions({ code }: { code: string }) {
  const parcel = useApiQuery('GET /staff/parcels/:code', { params: { code } });
  return (
    <QueryState query={parcel}>
      {(data) => (
        <div className="space-y-6">
          <Section title={`Hạn chế hiện có · ${data.landCode}`}>
            {data.restrictions.length === 0 && (
              <p className="text-ink-muted">Thửa đất không có hạn chế nào.</p>
            )}
            <ul className="divide-y divide-line-soft">
              {data.restrictions.map((restriction) => (
                <li key={restriction.id} className="space-y-2 py-4">
                  <StatusBadge
                    tone={restriction.blocking ? 'danger' : 'warn'}
                    label={RESTRICTION_LABEL[restriction.kind]}
                  />
                  <p className="text-sm text-ink-muted">
                    Văn bản {restriction.basisNo} · từ {formatDateTime(restriction.imposedAt)}
                    {restriction.securedAmount && ` · bảo đảm ${money(restriction.securedAmount)}`}
                    {restriction.mortgagee && ` · ${restriction.mortgagee}`}
                  </p>
                  <Lift restriction={restriction} />
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Ghi nhận hạn chế mới">
            <Impose parcel={data} />
          </Section>
          <Section title="Đăng ký thế chấp">
            <Mortgage parcel={data} />
          </Section>
        </div>
      )}
    </QueryState>
  );
}

export function RestrictionsPage() {
  const [draft, setDraft] = useState('');
  const [code, setCode] = useState('');
  return (
    <>
      <PageHeader title="Hạn chế quyền">
        Kê biên, ngăn chặn, thu hồi, quy hoạch và thế chấp theo văn bản của cơ quan có thẩm quyền.
      </PageHeader>
      <Guard roles={['ENFORCER']}>
        <div className="space-y-6">
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              setCode(draft.trim());
            }}
          >
            <Field label="Mã thửa đất">
              {(props) => (
                <TextInput
                  {...props}
                  value={draft}
                  onChange={(event) => {
                    setDraft(event.target.value);
                  }}
                  className="font-mono"
                />
              )}
            </Field>
            <Button type="submit" disabled={draft.trim() === ''}>
              Tra cứu
            </Button>
          </form>
          {code && <ParcelRestrictions key={code} code={code} />}
        </div>
      </Guard>
    </>
  );
}
