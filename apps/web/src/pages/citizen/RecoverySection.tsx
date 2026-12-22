import { useState } from 'react';
import { api } from '../../api/client.js';
import { useApiMutation, useApiQuery } from '../../api/queries.js';
import { formatDateTime } from '../../copy/format.js';
import { Alert } from '../../ui/Alert.js';
import { Button } from '../../ui/Button.js';
import { DocumentInput } from '../../ui/DocumentInput.js';
import { Section } from '../../ui/layout.js';
import { ErrorWithRetry, QueryState } from '../../ui/QueryState.js';
import { StatusBadge } from '../../ui/StatusBadge.js';
import { shortAddress } from '../../wallet/WalletPanel.js';
import { useWallet } from '../../wallet/WalletProvider.js';

const RECOVERY_STATUS = {
  WAITING: { tone: 'waiting', label: 'Đang chờ hết thời gian phản đối' },
  READY: { tone: 'info', label: 'Cán bộ đã xác nhận, chờ ghi nhận' },
  OBJECTED: { tone: 'danger', label: 'Đã bị phản đối' },
  DONE: { tone: 'ok', label: 'Đã thay ví' },
} as const;

/** Lost wallet: the new wallet proves itself, then a waiting period lets the real owner object. */
export function RecoverySection() {
  const { signer } = useWallet();
  const mine = useApiQuery('GET /wallets/recoveries');
  const advance = useApiMutation('POST /wallets/recovery/:id/advance');
  const request = useApiMutation('POST /wallets/recovery');
  const [evidence, setEvidence] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const start = async () => {
    if (!signer || !evidence) return;
    setError(null);
    try {
      const { message } = await api('POST /auth/wallet/nonce', {
        body: { address: signer.address },
      });
      const signature = await signer.signMessage(message);
      await request.mutateAsync({ body: { message, signature, evidenceDocId: evidence } });
    } catch (caught) {
      setError(caught);
    }
  };

  return (
    <Section title="Mất ví">
      <p className="text-ink-muted">
        Chọn ví mới bằng nút “Ví”, tải lên đơn đề nghị, rồi gửi yêu cầu. Sau thời gian chờ, cán bộ
        đất đai xác nhận thay ví. Trong thời gian chờ, nếu không phải bạn gửi, hãy bấm phản đối.
      </p>
      <QueryState
        query={mine}
        isEmpty={(items) => items.length === 0}
        empty="Bạn chưa có yêu cầu khôi phục ví nào."
      >
        {(items) => (
          <ul className="divide-y divide-line-soft">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span>
                  Ví mới <span className="font-mono">{shortAddress(item.newWallet)}</span>, chờ đến{' '}
                  {formatDateTime(item.waitUntil)}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <StatusBadge {...RECOVERY_STATUS[item.status]} />
                  {item.status === 'WAITING' && (
                    <Button
                      variant="danger"
                      busy={advance.isPending}
                      onClick={() => {
                        advance.mutate({ params: { id: item.id }, body: { action: 'OBJECT' } });
                      }}
                    >
                      Phản đối
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      <DocumentInput
        label="Đơn đề nghị khôi phục ví"
        kind="IDENTITY_EVIDENCE"
        containsPersonalData
        onChange={setEvidence}
      />
      <Button onClick={() => void start()} disabled={!signer || !evidence} busy={request.isPending}>
        Gửi yêu cầu khôi phục bằng ví {signer ? shortAddress(signer.address) : 'đang chọn'}
      </Button>
      {request.isSuccess && (
        <Alert tone="ok" title="Đã gửi yêu cầu. Theo dõi trạng thái ở danh sách trên." />
      )}
      {error !== null && <ErrorWithRetry error={error} />}
      {advance.isError && <ErrorWithRetry error={advance.error} />}
    </Section>
  );
}
