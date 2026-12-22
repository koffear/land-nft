import { describe, expect, it } from 'vitest';
import {
  identityRegistryAbi,
  landEscrowAbi,
  landRegistryAbi,
  vndSettlementTokenAbi,
} from '../src/index.js';

const writes = (abi: readonly { type: string; name?: string; stateMutability?: string }[]) =>
  abi
    .filter(
      (item) =>
        item.type === 'function' &&
        item.stateMutability !== 'view' &&
        item.stateMutability !== 'pure',
    )
    .map((item) => item.name)
    .sort();

const ROLE_ADMIN = ['grantRole', 'renounceRole', 'revokeRole'];

// Rule 3: no function lets an admin move a record, take escrowed money or skip notary or tax.
// A new state-changing function fails here until someone checks it against that rule.
describe('hàm ghi của bốn hợp đồng', () => {
  it('LandEscrow moves money only through the deal steps', () => {
    expect(writes(landEscrowAbi)).toEqual(
      [
        ...ROLE_ADMIN,
        'approveAndSettle',
        'attestContractCancelled',
        'attestNotarized',
        'attestTaxNotice',
        'claimTimeout',
        'commitMortgageRelease',
        'consent',
        'createDeal',
        'fundBalance',
        'openDispute',
        'payObligation',
        'placeDeposit',
        'rejectRegistration',
        'resolveDispute',
        'submitRegistration',
        'voteCancel',
        'withdrawOffer',
      ].sort(),
    );
  });

  it('LandRegistry changes holders only through two officers or the escrow', () => {
    // transferFrom and safeTransferFrom are ERC-721 and always revert (test_StandardTransfersAreBlocked).
    expect(writes(landRegistryAbi)).toEqual(
      [
        ...ROLE_ADMIN,
        'approveChange',
        'lockForDeal',
        'propose',
        'registerMortgage',
        'reject',
        'releaseMortgage',
        'safeTransferFrom',
        'safeTransferFrom',
        'setRestriction',
        'settleSale',
        'transferFrom',
        'unlockDeal',
      ].sort(),
    );
  });

  it('VNDSettlementToken mints and burns only as bank lock and payout', () => {
    expect(writes(vndSettlementTokenAbi)).toEqual(
      [...ROLE_ADMIN, 'approve', 'lock', 'payout', 'transfer', 'transferFrom'].sort(),
    );
  });

  it('IdentityRegistry only registers people and their wallets', () => {
    expect(writes(identityRegistryAbi)).toEqual(
      [...ROLE_ADMIN, 'register', 'replaceWallet', 'setActive'].sort(),
    );
  });
});
