import { ROLE_CODES, type RoleCode } from '@land/domain';
import { useState } from 'react';
import { useApiMutation, useApiQuery } from '../../api/queries.js';
import type { AdminUser } from '../../api/responses.js';
import { Guard } from '../../app/Guard.js';
import { formatDateTime } from '../../copy/format.js';
import { Alert } from '../../ui/Alert.js';
import { Button } from '../../ui/Button.js';
import { Field, Select } from '../../ui/fields.js';
import { Facts, PageHeader, Section } from '../../ui/layout.js';
import { ErrorWithRetry, QueryState } from '../../ui/QueryState.js';

function AssignRole({ user }: { user: AdminUser }) {
  const organizations = useApiQuery('GET /admin/organizations');
  const assign = useApiMutation('POST /admin/staff-assignments');
  const [role, setRole] = useState<RoleCode>('LAND_OFFICER');
  const [organization, setOrganization] = useState('');
  return (
    <QueryState
      query={organizations}
      isEmpty={(items) => items.length === 0}
      empty="Chưa có tổ chức nào."
    >
      {(items) => {
        const organizationId = organization || (items[0]?.id ?? '');
        return (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Vai trò">
              {(props) => (
                <Select
                  {...props}
                  value={role}
                  onChange={(event) => {
                    setRole(
                      ROLE_CODES.find((code) => code === event.target.value) ?? 'LAND_OFFICER',
                    );
                  }}
                >
                  {ROLE_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Tổ chức">
              {(props) => (
                <Select
                  {...props}
                  value={organizationId}
                  onChange={(event) => {
                    setOrganization(event.target.value);
                  }}
                >
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Button
              variant="secondary"
              busy={assign.isPending}
              onClick={() => {
                assign.mutate({ body: { userId: user.id, organizationId, roleCode: role } });
              }}
            >
              Phân công
            </Button>
            {assign.isSuccess && (
              <Alert
                tone="ok"
                title="Đã phân công; có hiệu lực từ lần thao tác tiếp theo của người này."
              />
            )}
            {assign.isError && <ErrorWithRetry error={assign.error} />}
          </div>
        );
      }}
    </QueryState>
  );
}

function Users() {
  const users = useApiQuery('GET /admin/users', { query: { limit: 100 } });
  return (
    <QueryState
      query={users}
      isEmpty={(data) => data.items.length === 0}
      empty="Chưa có tài khoản nào."
    >
      {(data) => (
        <ul className="divide-y divide-line-soft">
          {data.items.map((user) => (
            <li key={user.id} className="space-y-2 py-4">
              <p className="font-semibold">{user.displayName}</p>
              <p className="text-sm text-ink-muted">
                {user.roles.length === 0
                  ? 'Người dân'
                  : user.roles.map((item) => `${item.role} · ${item.organization}`).join('; ')}{' '}
                · đăng nhập gần nhất {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'chưa'}
              </p>
              <AssignRole user={user} />
            </li>
          ))}
        </ul>
      )}
    </QueryState>
  );
}

function Sync() {
  const sync = useApiQuery('GET /admin/sync');
  return (
    <QueryState query={sync}>
      {(data) => (
        <div className="space-y-3">
          {data.openMismatches > 0 && (
            <Alert
              tone="warn"
              title={`${data.openMismatches} sai lệch chưa xử lý giữa cơ sở dữ liệu và hệ thống gốc.`}
            />
          )}
          <Facts
            items={[
              ['Khối mới nhất', data.head],
              ...data.contracts.map((item): [string, string] => [
                item.contract,
                `chậm ${item.lag} khối · ${formatDateTime(item.updatedAt)}`,
              ]),
              ['Sự kiện chưa xử lý', String(data.unprocessedEvents)],
              ...Object.entries(data.outbox).map(([status, count]): [string, string] => [
                `Hàng đợi gửi · ${status}`,
                String(count),
              ]),
            ]}
          />
        </div>
      )}
    </QueryState>
  );
}

export function AdminPage() {
  return (
    <>
      <PageHeader title="Quản trị">
        Phân công cán bộ và theo dõi đồng bộ. Quản trị không chuyển được đất hay rút được tiền ký
        quỹ.
      </PageHeader>
      <Guard roles={['SYSTEM_ADMIN']}>
        <div className="space-y-6">
          <Section title="Đồng bộ">
            <Sync />
          </Section>
          <Section title="Tài khoản">
            <Users />
          </Section>
        </div>
      </Guard>
    </>
  );
}
