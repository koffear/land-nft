import { describe, expect, it } from 'vitest';
import { parseArtifactAbi, parseGeneratedAbi } from '../src/wiring/abi-sync.js';

const abi = [{ type: 'function', name: 'f', inputs: [], outputs: [] }];

describe('ABI sync parsers', () => {
  it('reads the array from a generated module', () => {
    const source = `// Generated.\nexport const fAbi = ${JSON.stringify(abi, null, 2)} as const;\n`;
    expect(parseGeneratedAbi(source)).toEqual(abi);
  });

  it('rejects a hand-edited module that is no longer one literal', () => {
    expect(() => parseGeneratedAbi('export const fAbi = buildAbi();')).toThrow(/as const/);
  });

  it('reads the abi field from an artifact', () => {
    expect(parseArtifactAbi(JSON.stringify({ contractName: 'F', abi }))).toEqual(abi);
    expect(() => parseArtifactAbi('{}')).toThrow(/abi/);
  });
});
