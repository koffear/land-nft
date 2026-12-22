/** Hardhat default account index for each demo actor on chain 31337 (prompt section 14). */
export const LOCAL_ACCOUNT_INDEX = {
  admin: 0,
  landOfficer: 1,
  landApprover: 2,
  notary: 3,
  taxOfficer: 4,
  escrowBank: 5,
  mortgageBank: 6,
  restrictionAuthority: 7,
  arbiter: 8,
  seller: 9,
  coHolder: 10,
  buyer: 11,
  treasury: 12,
} as const;

export type LocalActor = keyof typeof LOCAL_ACCOUNT_INDEX;

export const LOCAL_CHAIN_ID = 31337;
