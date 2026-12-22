import { useState } from 'react';
import { useConnect, useConnectors } from 'wagmi';
import { explain } from '../copy/problems.js';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';
import { Dialog } from '../ui/Dialog.js';
import { Field, Select } from '../ui/fields.js';
import { browserSigner } from './wagmi.js';
import { useWallet } from './WalletProvider.js';

export const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

/** Header button that opens the wallet chooser: a browser wallet, or a Hardhat account in demo mode. */
export function WalletPanel() {
  const { signer, choose, demoAccounts } = useWallet();
  const connectors = useConnectors();
  const { mutateAsync: connect, isPending } = useConnect();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const connectBrowser = async () => {
    setError(null);
    try {
      const connector = connectors[0];
      if (!connector)
        throw new Error('Trình duyệt chưa có ví. Cài một ví hỗ trợ Ethereum rồi thử lại.');
      await connect({ connector });
      choose(await browserSigner());
      setOpen(false);
    } catch (caught) {
      setError(caught);
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setOpen(true);
        }}
      >
        {signer ? `Ví: ${shortAddress(signer.address)}` : 'Ví'}
      </Button>
      <Dialog
        open={open}
        title="Chọn ví để ký"
        onClose={() => {
          setOpen(false);
        }}
      >
        <p className="text-ink-muted">
          Ví dùng để ký các bước của giao dịch. Hệ thống không giữ khóa ví của bạn.
        </p>
        {signer && (
          <p>
            Đang dùng: <strong>{signer.label}</strong>{' '}
            <span className="font-mono">{shortAddress(signer.address)}</span>
          </p>
        )}
        <Button onClick={() => void connectBrowser()} busy={isPending}>
          Kết nối ví trình duyệt
        </Button>
        {demoAccounts && (
          <Field label="Hoặc dùng tài khoản thử nghiệm (chỉ có ở chế độ demo)">
            {(props) => (
              <Select
                {...props}
                value={signer?.address ?? ''}
                onChange={(event) => {
                  choose(
                    demoAccounts.find((account) => account.address === event.target.value) ?? null,
                  );
                }}
              >
                <option value="">— Chọn tài khoản —</option>
                {demoAccounts.map((account) => (
                  <option key={account.address} value={account.address}>
                    {account.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {error !== null && <Alert tone="danger" title={explain(error).message} />}
        <div className="flex justify-end">
          <Button
            variant="secondary"
            onClick={() => {
              setOpen(false);
            }}
          >
            Đóng
          </Button>
        </div>
      </Dialog>
    </>
  );
}
