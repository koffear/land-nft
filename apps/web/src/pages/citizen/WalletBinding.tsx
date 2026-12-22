import type { RoleCode } from '@land/domain';
import { ROLES } from '@land/domain';
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useApiMutation } from '../../api/queries.js';
import type { Me } from '../../api/responses.js';
import { Alert } from '../../ui/Alert.js';
import { Button } from '../../ui/Button.js';
import { Field, Select } from '../../ui/fields.js';
import { ErrorWithRetry } from '../../ui/QueryState.js';
import { shortAddress } from '../../wallet/WalletPanel.js';
import { useWallet } from '../../wallet/WalletProvider.js';

/** Proves the chosen wallet belongs to this person by signing a one-time sign-in message (EIP-4361). */
export function WalletBinding({ me }: { me: Me }) {
  const { signer } = useWallet();
  const verify = useApiMutation('POST /auth/wallet/verify');
  const [role, setRole] = useState<RoleCode | ''>(me.roles[0]?.role ?? '');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const staff = me.party === null;

  if (!signer)
    return (
      <Alert tone="info" title="Chọn ví bằng nút “Ví” ở đầu trang, rồi quay lại đây để gắn ví." />
    );

  const bind = async () => {
    setError(null);
    setBusy(true);
    try {
      const { message } = await api('POST /auth/wallet/nonce', {
        body: { address: signer.address },
      });
      const signature = await signer.signMessage(message);
      await verify.mutateAsync({
        body: {
          message,
          signature,
          purpose: staff ? 'STAFF' : 'PERSONAL',
          ...(staff && role && { role }),
        },
      });
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p>
        Ví đang chọn: <span className="font-mono">{shortAddress(signer.address)}</span>. Ví sẽ hiện
        một tin nhắn đăng nhập để bạn ký; ký tin nhắn không tốn phí và không chuyển tiền.
      </p>
      {staff && (
        <Field label="Gắn ví công vụ cho vai trò">
          {(props) => (
            <Select
              {...props}
              value={role}
              onChange={(event) => {
                setRole(event.target.value as RoleCode);
              }}
            >
              {me.roles.map((item) => (
                <option key={`${item.role}-${item.organizationId}`} value={item.role}>
                  {ROLES[item.role].description} — {item.organizationName}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Button onClick={() => void bind()} busy={busy}>
        Gắn ví này với tài khoản
      </Button>
      {verify.isSuccess && (
        <Alert tone="ok" title="Đã gắn ví. Cán bộ đất đai sẽ định danh ví này trên hệ thống." />
      )}
      {error !== null && <ErrorWithRetry error={error} />}
    </div>
  );
}
