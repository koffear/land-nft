import { LOCAL_ACCOUNT_INDEX, type LocalActor } from '@land/chain/browser';
import { http, createWalletClient } from 'viem';
import { mnemonicToAccount } from 'viem/accounts';
import { appChain } from './chain.js';
import { type Signer, signerFrom } from './signer.js';

// Loaded only through import() in demo mode; the production build test checks this file stays out.
// The public Hardhat test mnemonic: these accounts hold value only on a local chain.
const HARDHAT_MNEMONIC = 'test test test test test test test test test test test junk';

const ACTOR_LABEL: Record<LocalActor, string> = {
  admin: 'Quản trị triển khai',
  landOfficer: 'Cán bộ thụ lý',
  landApprover: 'Người ký duyệt',
  notary: 'Công chứng viên',
  taxOfficer: 'Cán bộ thuế',
  escrowBank: 'Ngân hàng ký quỹ',
  mortgageBank: 'Ngân hàng nhận thế chấp',
  restrictionAuthority: 'Cơ quan ghi hạn chế',
  arbiter: 'Trọng tài',
  seller: 'Bên bán mẫu',
  coHolder: 'Người cùng sử dụng đất mẫu',
  buyer: 'Bên mua mẫu',
  treasury: 'Kho bạc',
};

/** Accounts past the named ones, for people the deployment does not name. */
const SPARE: readonly [number, string][] = [
  [13, 'Người thừa kế mẫu'],
  [14, 'Ví thay thế khi khôi phục'],
];

export const DEMO_ACCOUNTS: readonly Signer[] = [
  ...(Object.entries(LOCAL_ACCOUNT_INDEX) as [LocalActor, number][]).map(([actor, index]) =>
    demoSigner(index, ACTOR_LABEL[actor]),
  ),
  ...SPARE.map(([index, label]) => demoSigner(index, label)),
];

function demoSigner(addressIndex: number, label: string): Signer {
  const account = mnemonicToAccount(HARDHAT_MNEMONIC, { addressIndex });
  return signerFrom(
    createWalletClient({ account, chain: appChain, transport: http() }),
    `${label} (Hardhat #${addressIndex})`,
  );
}
