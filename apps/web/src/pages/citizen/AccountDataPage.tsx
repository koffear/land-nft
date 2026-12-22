import type { z } from 'zod';
import type { dataRequestSchema } from '@land/domain';
import { useState } from 'react';
import { useApiMutation, useApiQuery } from '../../api/queries.js';
import { Guard } from '../../app/Guard.js';
import { formatDateTime } from '../../copy/format.js';
import { Alert } from '../../ui/Alert.js';
import { Button } from '../../ui/Button.js';
import { Field, Select } from '../../ui/fields.js';
import { PageHeader, Section } from '../../ui/layout.js';
import { ErrorWithRetry, QueryState } from '../../ui/QueryState.js';
import { StatusBadge } from '../../ui/StatusBadge.js';

type RequestKind = z.input<typeof dataRequestSchema>['kind'];

const REQUEST_KINDS: readonly [RequestKind, string][] = [
  ['ACCESS', 'Xem toàn bộ dữ liệu về tôi'],
  ['CORRECTION', 'Sửa dữ liệu sai'],
  ['DELETION', 'Xóa dữ liệu của tôi'],
  ['RESTRICTION', 'Hạn chế xử lý dữ liệu'],
  ['OBJECTION', 'Phản đối xử lý dữ liệu'],
];

function Consents() {
  const consents = useApiQuery('GET /me/consents');
  const withdraw = useApiMutation('DELETE /me/consents/:id');
  return (
    <Section title="Các đồng ý bạn đã cho">
      <QueryState
        query={consents}
        isEmpty={(items) => items.length === 0}
        empty="Bạn chưa đồng ý chia sẻ dữ liệu cho ai."
      >
        {(items) => (
          <ul className="divide-y divide-line-soft">
            {items.map((consent) => (
              <li
                key={consent.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <span>
                  {consent.purpose} · từ {formatDateTime(consent.grantedAt)}
                  {consent.expiresAt && ` đến ${formatDateTime(consent.expiresAt)}`}
                </span>
                {consent.withdrawnAt ? (
                  <StatusBadge
                    tone="waiting"
                    label={`Đã rút lúc ${formatDateTime(consent.withdrawnAt)}`}
                  />
                ) : (
                  <Button
                    variant="secondary"
                    busy={withdraw.isPending}
                    onClick={() => {
                      withdraw.mutate({ params: { id: consent.id } });
                    }}
                  >
                    Rút đồng ý
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {withdraw.isError && <ErrorWithRetry error={withdraw.error} />}
    </Section>
  );
}

function DataRequest() {
  const [kind, setKind] = useState<RequestKind>('ACCESS');
  const submit = useApiMutation('POST /me/data-requests');
  const result = submit.data;
  return (
    <Section title="Yêu cầu về dữ liệu cá nhân">
      <Field label="Bạn muốn">
        {(props) => (
          <Select
            {...props}
            value={kind}
            onChange={(event) => {
              setKind(
                REQUEST_KINDS.find(([value]) => value === event.target.value)?.[0] ?? 'ACCESS',
              );
            }}
          >
            {REQUEST_KINDS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button
        busy={submit.isPending}
        onClick={() => {
          submit.mutate({ body: { kind } });
        }}
      >
        Gửi yêu cầu
      </Button>
      {result?.status === 'REJECTED' && (
        <Alert tone="warn" title="Không xóa được dữ liệu này">
          {result.legalReason}
        </Alert>
      )}
      {result?.status === 'COMPLETED' && (
        <Alert tone="ok" title="Đã xóa dữ liệu không còn cần lưu." />
      )}
      {result?.status === 'OPEN' && (
        <Alert tone="ok" title={`Đã nhận yêu cầu. Hạn trả lời: ${formatDateTime(result.dueAt)}.`} />
      )}
      {submit.isError && <ErrorWithRetry error={submit.error} />}
    </Section>
  );
}

export function AccountDataPage() {
  return (
    <>
      <PageHeader title="Dữ liệu cá nhân">
        Xem và rút các đồng ý chia sẻ, hoặc gửi yêu cầu về dữ liệu của bạn. Hồ sơ đất đai và giao
        dịch phải lưu theo quy định.
      </PageHeader>
      <Guard>
        <div className="space-y-6">
          <Consents />
          <DataRequest />
        </div>
      </Guard>
    </>
  );
}
