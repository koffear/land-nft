import type { TxRequest } from '@land/chain/browser';
import { useState } from 'react';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';
import { Dialog } from '../ui/Dialog.js';
import { Facts, TechnicalDetails } from '../ui/layout.js';
import { ErrorWithRetry } from '../ui/QueryState.js';
import { useNotice } from '../ui/Notice.js';
import { type TxPhase, useTx } from './useTx.js';

/** What the person reads before signing: the act, the money, what follows, and whether it can be undone (prompt 11.2). */
interface SignSummary {
  what: string;
  amount?: string | undefined;
  consequence: string;
  reversible: boolean;
}

interface TxButtonProps {
  label: string;
  summary: SignSummary;
  prepare: () => Promise<{ txRequest?: TxRequest | undefined }>;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}

const PHASE_TEXT: Record<Exclude<TxPhase, 'idle' | 'error' | 'done'>, string> = {
  preparing: 'Đang kiểm tra trước với hệ thống…',
  signing: 'Mở ví để ký. Kiểm tra nội dung trong ví rồi xác nhận.',
  waiting: 'Đã ký. Đang chờ hệ thống ghi nhận…',
};

export function TxButton({
  label,
  summary,
  prepare,
  variant = 'primary',
  disabled,
}: TxButtonProps) {
  const [open, setOpen] = useState(false);
  const tx = useTx();
  const notice = useNotice();
  const confirm = () =>
    void tx.run(prepare).then((ok) => {
      if (!ok) return;
      // The step usually leaves the page once the indexer has it, taking this button and dialog along.
      notice(`Đã xong: ${label}. Trang đã cập nhật.`);
      setOpen(false);
    });
  const busy = tx.phase === 'preparing' || tx.phase === 'signing' || tx.phase === 'waiting';

  return (
    <>
      <Button
        variant={variant}
        disabled={disabled}
        onClick={() => {
          tx.reset();
          setOpen(true);
        }}
      >
        {label}
      </Button>
      <Dialog
        open={open}
        title={label}
        onClose={() => {
          setOpen(false);
        }}
      >
        <Facts
          items={[
            ['Việc sẽ làm', summary.what],
            ...(summary.amount ? ([['Số tiền', summary.amount]] as const) : []),
            ['Sau khi ký', summary.consequence],
            [
              'Có hoàn tác được không',
              summary.reversible
                ? 'Có, theo các bước kết thúc giao dịch'
                : 'Không. Hãy kiểm tra kỹ trước khi ký.',
            ],
          ]}
        />
        {(tx.phase === 'preparing' || tx.phase === 'signing' || tx.phase === 'waiting') && (
          <Alert tone="waiting" title={PHASE_TEXT[tx.phase]} />
        )}
        {tx.phase === 'error' && <ErrorWithRetry error={tx.error} />}
        {tx.hash && <TechnicalDetails>Mã giao dịch: {tx.hash}</TechnicalDetails>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setOpen(false);
            }}
            disabled={tx.phase === 'signing'}
          >
            Để sau
          </Button>
          <Button variant={variant} busy={busy} onClick={confirm}>
            Ký và gửi
          </Button>
        </div>
      </Dialog>
    </>
  );
}
