import type { Abi, AbiParameter, Address } from 'viem';
import type { DeployedContract } from './deployment.js';

/** JSON-safe chain value: integers travel as decimal strings, never as JSON numbers (prompt 8.4). */
export type JsonArg = string | number | boolean | JsonArg[] | { [key: string]: JsonArg };

/** What the API hands the web to sign (prompt 8.1); the web checks `address` against the deployment. */
export interface TxRequest {
  chainId: number;
  contract: DeployedContract;
  address: Address;
  functionName: string;
  args: JsonArg[];
  from: Address;
}

export function toJsonArg(value: unknown): JsonArg {
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    return value;
  if (Array.isArray(value)) return value.map(toJsonArg);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toJsonArg(item)]));
  }
  throw new TypeError(`Giá trị không gửi được qua JSON: ${String(value)}`);
}

const INTEGER = /^u?int\d*$/;

function revive(parameter: AbiParameter, value: JsonArg): unknown {
  const array = /^(.*)\[\d*\]$/.exec(parameter.type);
  if (array?.[1] !== undefined) {
    if (!Array.isArray(value)) throw new TypeError(`${parameter.name ?? ''} phải là mảng`);
    const element = { ...parameter, type: array[1] };
    return value.map((item) => revive(element, item));
  }
  if (parameter.type === 'tuple' && 'components' in parameter) {
    if (typeof value !== 'object' || Array.isArray(value))
      throw new TypeError(`${parameter.name ?? ''} phải là đối tượng`);
    return Object.fromEntries(
      parameter.components.map((component) => [
        component.name ?? '',
        revive(component, value[component.name ?? ''] ?? ''),
      ]),
    );
  }
  if (INTEGER.test(parameter.type)) {
    if (typeof value !== 'string' && typeof value !== 'number')
      throw new TypeError(`${parameter.name ?? ''} phải là số nguyên`);
    return BigInt(value);
  }
  return value;
}

/** Turns TxRequest.args back into the values viem encodes, using the ABI of the named function. */
export function reviveArgs(abi: Abi, functionName: string, args: readonly JsonArg[]): unknown[] {
  const fn = abi.find(
    (item) =>
      item.type === 'function' && item.name === functionName && item.inputs.length === args.length,
  );
  if (fn?.type !== 'function')
    throw new TypeError(`Không có hàm ${functionName} với ${args.length} tham số`);
  return fn.inputs.map((input, index) => revive(input, args[index] ?? ''));
}
