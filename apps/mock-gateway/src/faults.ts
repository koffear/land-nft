import { z } from 'zod';

const FAULT_GROUPS = ['vneid', 'bank', 'lis', 'tax'] as const;
export type FaultGroup = (typeof FAULT_GROUPS)[number] | 'dev';

/** Upper bound for an injected delay, so a test typo cannot hang the suite. */
const MAX_FAULT_DELAY_MS = 120_000;

export const faultSchema = z.object({
  group: z.enum(FAULT_GROUPS),
  mode: z.enum(['delay', 'timeout', 'duplicate', 'reject']),
  delayMs: z.number().int().min(0).max(MAX_FAULT_DELAY_MS).default(0),
  times: z.number().int().positive().default(1),
});

export type Fault = z.infer<typeof faultSchema>;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Faults armed through `/dev/faults`; each fires on the next `times` requests of its group. */
export class FaultPlan {
  private readonly armed = new Map<FaultGroup, Fault>();

  arm(fault: Fault): void {
    this.armed.set(fault.group, fault);
  }

  clear(): void {
    this.armed.clear();
  }

  take(group: FaultGroup): Fault | undefined {
    const fault = this.armed.get(group);
    if (!fault) return undefined;
    if (fault.times <= 1) this.armed.delete(group);
    else this.armed.set(group, { ...fault, times: fault.times - 1 });
    return fault;
  }
}
