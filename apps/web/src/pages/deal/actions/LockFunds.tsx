import { useState } from 'react';
import { useApiMutation, useApiQuery } from '../../../api/queries.js';
import type { DealView } from '../../../api/responses.js';
import { money } from '../../../copy/format.js';
import { LOCK_PURPOSE_LABEL } from '../../../copy/labels.js';
import { Alert } from '../../../ui/Alert.js';
import { Button } from '../../../ui/Button.js';
import { Field, Select } from '../../../ui/fields.js';
import { ErrorWithRetry, QueryState } from '../../../ui/QueryState.js';
import { lockPlan } from '../amounts.js';

/** A bank instruction, not a signature: the bank freezes the money and issues receipts to the person's wallet. */
export function LockFunds({ deal, side }: { deal: DealView; side: 'SELLER' | 'BUYER' }) {
  const banks = useApiQuery('GET /banks');
  const lock = useApiMutation('POST /deals/:id/lock-instructions');
  const [bankId, setBankId] = useState('');
  const plan = lockPlan(deal, side);
  if (plan.amount === 0n)
    return (
      <Alert
        tone="ok"
        title={`Đã yêu cầu phong tỏa đủ ${LOCK_PURPOSE_LABEL[plan.purpose]?.toLowerCase() ?? ''}. Xem trạng thái ở mục “Tiền đang ở đâu”.`}
      />
    );
  return (
    <QueryState
      query={banks}
      isEmpty={(items) => items.length === 0}
      empty="Chưa có ngân hàng nào tham gia."
    >
      {(items) => (
        <div className="space-y-3">
          <Field label="Ngân hàng giữ tiền của bạn">
            {(props) => (
              <Select
                {...props}
                value={bankId || (items[0]?.id ?? '')}
                onChange={(event) => {
                  setBankId(event.target.value);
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
          <Button
            busy={lock.isPending}
            onClick={() => {
              lock.mutate({
                params: { id: deal.id },
                body: {
                  purpose: plan.purpose,
                  amount: plan.amount.toString(),
                  bankOrgId: bankId || (items[0]?.id ?? ''),
                },
              });
            }}
          >
            Yêu cầu phong tỏa {money(plan.amount)} (
            {LOCK_PURPOSE_LABEL[plan.purpose]?.toLowerCase()})
          </Button>
          {lock.isSuccess && (
            <Alert
              tone="ok"
              title="Đã gửi yêu cầu. Ngân hàng xác nhận trong ít phút; trang tự cập nhật."
            />
          )}
          {lock.isError && <ErrorWithRetry error={lock.error} />}
        </div>
      )}
    </QueryState>
  );
}
