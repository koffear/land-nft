/** Same order as `LandEscrow.State`; the index is the on-chain enum value. */
export const ONCHAIN_DEAL_STATES = [
  'NONE',
  'CREATED',
  'DEPOSITED',
  'FUNDED',
  'NOTARIZED',
  'TAX_NOTICED',
  'TAX_PAID',
  'REGISTERING',
  'SETTLED',
  'REFUNDED',
  'DISPUTED',
] as const;

export type OnchainDealState = (typeof ONCHAIN_DEAL_STATES)[number];

/** `deals.state`: a deal starts as an off-chain DRAFT; NONE only means "no such deal" on chain. */
export const DEAL_STATES = [
  'DRAFT',
  ...ONCHAIN_DEAL_STATES.filter(
    (state): state is Exclude<OnchainDealState, 'NONE'> => state !== 'NONE',
  ),
] as const;

export type DealState = 'DRAFT' | Exclude<OnchainDealState, 'NONE'>;

export const CLOSED_DEAL_STATES: readonly DealState[] = ['SETTLED', 'REFUNDED'];

export function dealStateFromChain(value: number): OnchainDealState {
  const state = ONCHAIN_DEAL_STATES[value];
  if (state === undefined) throw new RangeError(`Unknown LandEscrow.State ${value}`);
  return state;
}
