import { type ReactNode, createContext, useContext, useEffect, useMemo, useState } from 'react';
import { DEMO_ON_THIS_CHAIN } from './chain.js';
import type { Signer } from './signer.js';

interface WalletState {
  signer: Signer | null;
  choose: (signer: Signer | null) => void;
  /** Hardhat accounts, only in demo mode on the local chain; null otherwise. */
  demoAccounts: readonly Signer[] | null;
  /** The wallet that must sign for `address`: the chosen one, or in demo mode the matching local account. */
  signerFor: (address: string) => Signer;
}

const WalletContext = createContext<WalletState | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [signer, choose] = useState<Signer | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<readonly Signer[] | null>(null);

  useEffect(() => {
    // The flag is a build-time literal here, so a normal build drops this import and its chunk (prompt 11.3).
    if (import.meta.env.VITE_DEMO_MODE !== 'true' || !DEMO_ON_THIS_CHAIN) return;
    import('./demo-accounts.js').then(
      (module) => {
        setDemoAccounts(module.DEMO_ACCOUNTS);
      },
      (error: unknown) => {
        console.error('Không tải được tài khoản demo', error);
      },
    );
  }, []);

  const value = useMemo<WalletState>(
    () => ({
      signer,
      choose,
      demoAccounts,
      signerFor: (address) => {
        const same = (candidate: Signer) =>
          candidate.address.toLowerCase() === address.toLowerCase();
        const found = signer && same(signer) ? signer : demoAccounts?.find(same);
        if (!found)
          throw new Error(`Hãy kết nối ví ${address} (nút “Ví” ở đầu trang) trước khi ký.`);
        return found;
      },
    }),
    [signer, demoAccounts],
  );
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletState {
  const state = useContext(WalletContext);
  if (!state) throw new Error('useWallet cần WalletProvider');
  return state;
}
