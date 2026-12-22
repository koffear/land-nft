import { useState } from 'react';
import { Link } from 'react-router';
import { useApiMutation, useApiQuery } from '../../api/queries.js';
import { Guard } from '../../app/Guard.js';
import { pathTo } from '../../app/paths.js';
import { formatDateTime } from '../../copy/format.js';
import { CHANGE_KIND_LABEL, CHANGE_STATUS_LABEL } from '../../copy/labels.js';
import { useSession } from '../../session/session.js';
import { Alert } from '../../ui/Alert.js';
import { Button } from '../../ui/Button.js';
import { DocumentInput } from '../../ui/DocumentInput.js';
import { Field, TextInput } from '../../ui/fields.js';
import { PageHeader, Section } from '../../ui/layout.js';
import { ErrorWithRetry, QueryState } from '../../ui/QueryState.js';

// shortcut: web drafts only MINT; other change kinds need a payload editor, add one when officers draft them here.
function MintForm() {
  const create = useApiMutation('POST /change-requests');
  const [landCode, setLandCode] = useState('');
  const [basis, setBasis] = useState<string | null>(null);
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (basis)
          create.mutate({
            body: { kind: 'MINT', landCode: landCode.trim(), legalBasisDocId: basis },
          });
      }}
    >
      <Field
        label="Mã thửa đất trong hệ thống thông tin đất đai"
        hint="Thông tin người đứng tên lấy từ hồ sơ địa chính."
      >
        {(props) => (
          <TextInput
            {...props}
            value={landCode}
            onChange={(event) => {
              setLandCode(event.target.value);
            }}
            className="font-mono"
          />
        )}
      </Field>
      <DocumentInput label="Căn cứ pháp lý" kind="LEGAL_BASIS" onChange={setBasis} />
      <Button type="submit" busy={create.isPending} disabled={!basis || landCode.trim() === ''}>
        Soạn hồ sơ
      </Button>
      {create.data && (
        <Alert tone="ok" title="Đã soạn hồ sơ.">
          <Link
            className="font-semibold text-accent underline"
            to={pathTo('change', { id: create.data.id })}
          >
            Mở hồ sơ để trình ký
          </Link>
        </Alert>
      )}
      {create.isError && <ErrorWithRetry error={create.error} />}
    </form>
  );
}

export function ChangesPage() {
  const changes = useApiQuery('GET /change-requests');
  const session = useSession();
  const officer = session.status === 'signed-in' && session.has('LAND_OFFICER');
  return (
    <>
      <PageHeader title="Hồ sơ biến động">
        Người soạn hồ sơ không được tự ký duyệt hồ sơ của mình.
      </PageHeader>
      <Guard roles={['LAND_OFFICER', 'LAND_APPROVER']}>
        <div className="space-y-6">
          {officer && (
            <Section title="Đưa thửa đất lên hệ thống lần đầu">
              <MintForm />
            </Section>
          )}
          <Section title="Danh sách hồ sơ">
            <QueryState
              query={changes}
              isEmpty={(items) => items.length === 0}
              empty="Chưa có hồ sơ nào."
            >
              {(items) => (
                <ul className="divide-y divide-line-soft">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <span>
                        {CHANGE_KIND_LABEL[item.kind] ?? item.kind} ·{' '}
                        <span className="font-mono">{item.land_code ?? '—'}</span>
                        <span className="block text-sm text-ink-muted">
                          {CHANGE_STATUS_LABEL[item.status] ?? item.status} ·{' '}
                          {formatDateTime(item.created_at)}
                        </span>
                      </span>
                      <Link
                        className="inline-flex min-h-11 items-center font-semibold text-accent underline"
                        to={pathTo('change', { id: item.id })}
                      >
                        Mở
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </QueryState>
          </Section>
        </div>
      </Guard>
    </>
  );
}
