import { zodResolver } from '@hookform/resolvers/zod';
import { dealCreateSchema } from '@land/domain';
import { useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router';
import type { z } from 'zod';
import { useApiMutation, useApiQuery } from '../../api/queries.js';
import { Guard } from '../../app/Guard.js';
import { pathTo } from '../../app/paths.js';
import { money } from '../../copy/format.js';
import { RESTRICTION_LABEL } from '../../copy/labels.js';
import { Alert } from '../../ui/Alert.js';
import { Button } from '../../ui/Button.js';
import { DocumentInput } from '../../ui/DocumentInput.js';
import { Field, Select, TextInput } from '../../ui/fields.js';
import { PageHeader, Section } from '../../ui/layout.js';
import { ErrorWithRetry, QueryState } from '../../ui/QueryState.js';
import type { MyParcel } from '../../api/responses.js';

type DealForm = z.input<typeof dealCreateSchema>;

const DEFAULT_FUND_DAYS = 7;
const DEFAULT_NOTARIZE_DAYS = 30;

const amountHint = (value: string | undefined) =>
  value && /^\d+$/.test(value) ? `Bằng chữ số: ${money(value)}` : 'Nhập số đồng, không dấu chấm';

function DealFormView({ sellable }: { sellable: readonly MyParcel[] }) {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const check = useApiMutation('POST /deals/eligibility-check');
  const create = useApiMutation('POST /deals');
  const form = useForm<DealForm>({
    resolver: zodResolver(dealCreateSchema),
    defaultValues: {
      parcelId: search.get('thua') ?? '',
      buyerWallet: '',
      price: '',
      deposit: '',
      fundByDays: DEFAULT_FUND_DAYS,
      notarizeByDays: DEFAULT_NOTARIZE_DAYS,
      termsDocId: '',
    },
  });
  const { register, formState, watch, setValue, getValues, trigger } = form;

  const runCheck = async () => {
    if (!(await trigger(['parcelId', 'buyerWallet', 'price']))) return;
    const { parcelId, buyerWallet, price } = getValues();
    check.mutate({ body: { parcelId, buyerWallet, price } });
  };

  return (
    <form
      className="space-y-6"
      noValidate
      onSubmit={(event) =>
        void form.handleSubmit((values) => {
          create.mutate(
            { body: values },
            { onSuccess: ({ id }) => void navigate(pathTo('deal', { id })) },
          );
        })(event)
      }
    >
      <Section title="1. Thửa đất và bên mua">
        <Field
          label="Thửa đất bán"
          error={formState.errors.parcelId && 'Chọn một thửa đất bạn đứng tên đại diện'}
        >
          {(props) => (
            <Select {...props} {...register('parcelId')}>
              <option value="">— Chọn thửa —</option>
              {sellable.map((parcel) => (
                <option key={parcel.id} value={parcel.id}>
                  {parcel.landCode}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label="Ví của bên mua"
          hint="Bên mua xem địa chỉ ví ở trang Tài khoản của họ."
          error={formState.errors.buyerWallet?.message}
        >
          {(props) => (
            <TextInput
              {...props}
              {...register('buyerWallet')}
              autoComplete="off"
              className="font-mono"
            />
          )}
        </Field>
        <Field
          label="Giá chuyển nhượng (đồng)"
          hint={amountHint(watch('price'))}
          error={formState.errors.price?.message}
        >
          {(props) => <TextInput {...props} {...register('price')} inputMode="numeric" />}
        </Field>
        <Button variant="secondary" busy={check.isPending} onClick={() => void runCheck()}>
          Kiểm tra điều kiện
        </Button>
        {check.isError && <ErrorWithRetry error={check.error} />}
        {check.data && (
          <div className="space-y-2">
            {check.data.checks.map((item) => (
              <Alert key={item.rule} tone={item.passed ? 'ok' : 'danger'} title={item.reason} />
            ))}
            {check.data.warnings.map((kind) => (
              <Alert
                key={kind}
                tone="warn"
                title={`${RESTRICTION_LABEL[kind]}: bên mua sẽ phải xác nhận đã đọc trước khi đặt cọc.`}
              />
            ))}
          </div>
        )}
      </Section>
      <Section title="2. Tiền cọc, thời hạn và thỏa thuận">
        <Field
          label="Tiền cọc (đồng)"
          hint={amountHint(watch('deposit'))}
          error={formState.errors.deposit?.message}
        >
          {(props) => <TextInput {...props} {...register('deposit')} inputMode="numeric" />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Hạn bên mua nộp đủ tiền (số ngày)"
            error={formState.errors.fundByDays?.message}
          >
            {(props) => (
              <TextInput
                {...props}
                type="number"
                min={1}
                {...register('fundByDays', { valueAsNumber: true })}
              />
            )}
          </Field>
          <Field
            label="Hạn công chứng (số ngày)"
            hint="Phải sau hạn nộp đủ tiền."
            error={formState.errors.notarizeByDays?.message}
          >
            {(props) => (
              <TextInput
                {...props}
                type="number"
                min={2}
                {...register('notarizeByDays', { valueAsNumber: true })}
              />
            )}
          </Field>
        </div>
        <DocumentInput
          label="Thỏa thuận đặt cọc đã ký"
          kind="DEAL_TERMS"
          containsPersonalData
          error={formState.errors.termsDocId && 'Tải lên thỏa thuận đặt cọc'}
          onChange={(id) => {
            setValue('termsDocId', id ?? '', { shouldValidate: id !== null });
          }}
        />
      </Section>
      {create.isError && <ErrorWithRetry error={create.error} />}
      <Button type="submit" busy={create.isPending} disabled={check.data?.eligible !== true}>
        Lập giao dịch
      </Button>
      {check.data?.eligible !== true && (
        <p className="text-sm text-ink-muted">
          Bấm “Kiểm tra điều kiện” và đạt hết điều kiện thì mới lập được giao dịch.
        </p>
      )}
    </form>
  );
}

function NewDeal() {
  const parcels = useApiQuery('GET /parcels/mine');
  const representative = (items: readonly MyParcel[]) =>
    items.filter((parcel) => parcel.representative);
  return (
    <QueryState
      query={parcels}
      isEmpty={(items) => representative(items).length === 0}
      empty="Bạn chưa đứng tên đại diện thửa đất nào nên chưa lập được giao dịch bán."
    >
      {(items) => <DealFormView sellable={representative(items)} />}
    </QueryState>
  );
}

export function NewDealPage() {
  return (
    <>
      <PageHeader title="Lập giao dịch bán đất">
        Sau khi lập, bạn ký tạo giao dịch trên hệ thống ký quỹ; bên mua mới đặt cọc được từ lúc đó.
      </PageHeader>
      <Guard>
        <NewDeal />
      </Guard>
    </>
  );
}
