import {
  type DeployedContract,
  identityRegistryAbi,
  landEscrowAbi,
  landRegistryAbi,
  vndSettlementTokenAbi,
} from '@land/chain';
import { EVENT_TABLE } from '@land/indexer/event-table';
import type { Abi } from 'viem';

const ABIS: Record<DeployedContract, Abi> = {
  IdentityRegistry: identityRegistryAbi,
  LandRegistry: landRegistryAbi,
  VNDSettlementToken: vndSettlementTokenAbi,
  LandEscrow: landEscrowAbi,
};

type Table = Record<string, Record<string, unknown>>;

/** Pure comparison so the rule itself can be tested without the real table. */
export function compareEventCoverage(abis: Record<string, Abi>, table: Table): string[] {
  const problems: string[] = [];
  for (const [contract, abi] of Object.entries(abis)) {
    const events = new Set(abi.flatMap((item) => (item.type === 'event' ? [item.name] : [])));
    const entries = table[contract] ?? {};
    for (const event of events) {
      const entry = entries[event];
      if (entry === undefined)
        problems.push(
          `${contract}.${event} không có bộ xử lý trong indexer và không nằm trong danh sách bỏ qua`,
        );
      else if (
        typeof entry === 'object' &&
        entry !== null &&
        'ignored' in entry &&
        String(entry.ignored).trim() === ''
      )
        problems.push(`${contract}.${event} bị bỏ qua mà không ghi lý do`);
    }
    for (const name of Object.keys(entries)) {
      if (!events.has(name))
        problems.push(`Bảng sự kiện indexer có ${contract}.${name} nhưng ABI không có sự kiện này`);
    }
  }
  return problems.sort();
}

export function checkEventCoverage(): string[] {
  return compareEventCoverage(ABIS, EVENT_TABLE);
}
