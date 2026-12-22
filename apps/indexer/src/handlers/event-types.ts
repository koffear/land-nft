import type { Abi, ContractEventName, DecodeEventLogReturnType } from 'viem';
import type { Handler } from './context.js';

type EventArgs<A extends Abi, E extends ContractEventName<A>> = DecodeEventLogReturnType<
  A,
  E
>['args'];

export type EventHandlers<A extends Abi, E extends ContractEventName<A>> = {
  [K in E]: Handler<EventArgs<A, K>>;
};

/** An event the indexer deliberately does not apply, with the reason (W02). */
export interface Ignored {
  ignored: string;
}

/** Every event of a contract ABI, each either handled or ignored with a reason. */
export type EventTable<A extends Abi> = {
  [E in ContractEventName<A>]: Handler<EventArgs<A, E>> | Ignored;
};
