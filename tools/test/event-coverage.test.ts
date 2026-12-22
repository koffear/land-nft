import type { Abi } from 'viem';
import { describe, expect, it } from 'vitest';
import { checkEventCoverage, compareEventCoverage } from '../src/wiring/event-coverage.js';

const abi: Abi = [
  { type: 'event', name: 'Handled', inputs: [] },
  { type: 'event', name: 'Skipped', inputs: [] },
];

describe('W02 event coverage', () => {
  it('passes on the real indexer table', () => {
    expect(checkEventCoverage()).toEqual([]);
  });

  it('reports a missing handler, an empty reason and an extra entry', () => {
    const problems = compareEventCoverage(
      { Demo: abi },
      { Demo: { Skipped: { ignored: ' ' }, Gone: () => undefined } },
    );
    expect(problems).toHaveLength(3);
    expect(problems.join('\n')).toMatch(/Demo\.Handled/);
    expect(problems.join('\n')).toMatch(/Demo\.Skipped/);
    expect(problems.join('\n')).toMatch(/Demo\.Gone/);
  });
});
