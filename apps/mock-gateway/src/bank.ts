import { vndSettlementTokenAbi } from '@land/chain';
import {
  http,
  type Address,
  type Hex,
  createPublicClient,
  createWalletClient,
  getAddress,
  isAddress,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { z } from 'zod';
import type { Callback } from './callback.js';
import { HttpError, type Route, parseJson } from './http.js';

const amountSchema = z.string().regex(/^[1-9]\d*$/);
const addressSchema = z.string().refine((value) => isAddress(value), 'Địa chỉ ví không hợp lệ');
const accountSchema = z.object({ account: addressSchema, available: z.string().regex(/^\d+$/) });
const orderSchema = z.object({
  idempotencyKey: z.string().min(1),
  kind: z.enum(['LOCK', 'PAYOUT']),
  account: addressSchema,
  amount: amountSchema,
  bankRef: z.custom<Hex>((value) => typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value)),
});

type OrderRequest = z.infer<typeof orderSchema>;
type OrderStatus = 'ACCEPTED' | 'CONFIRMED' | 'FAILED';

interface Order {
  request: string;
  orderId: string;
  status: OrderStatus;
  txHash: Hex | null;
  reason: string | null;
}

export interface BankChain {
  submit: (
    kind: OrderRequest['kind'],
    account: Address,
    amount: bigint,
    bankRef: Hex,
  ) => Promise<Hex>;
  receiptsInCirculation: () => Promise<bigint>;
}

/** The mock bank signs `lock` and `payout` with its own key: the only server-held key (rule 8). */
export function createBankChain(rpcUrl: string, privateKey: Hex, token: Address): BankChain {
  const account = privateKeyToAccount(privateKey);
  const publicClient = createPublicClient({ transport: http(rpcUrl), cacheTime: 0 });
  const walletClient = createWalletClient({ account, transport: http(rpcUrl) });
  return {
    submit: async (kind, holder, amount, bankRef) => {
      const hash = await walletClient.writeContract({
        address: token,
        abi: vndSettlementTokenAbi,
        functionName: kind === 'LOCK' ? 'lock' : 'payout',
        args: [holder, amount, bankRef],
        chain: null,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw new Error(`Giao dịch ${hash} bị hoàn tác trên chuỗi`);
      return hash;
    },
    receiptsInCirculation: () =>
      publicClient.readContract({
        address: token,
        abi: vndSettlementTokenAbi,
        functionName: 'totalSupply',
      }),
  };
}

/**
 * Accounts hold available money; a lock moves it into the frozen pool and mints receipts, a payout
 * burns receipts and credits the payee. So the frozen pool always equals the receipts on chain.
 */
export function bankRoutes(
  chain: BankChain,
  callback: Callback,
  log: (entry: Record<string, unknown>) => void,
): Route[] {
  const available = new Map<Address, bigint>();
  const orders = new Map<string, Order>();
  let frozen = 0n;
  // One signer, one nonce sequence: orders go on chain strictly one after another.
  let queue = Promise.resolve();

  async function execute(order: Order, request: OrderRequest, duplicate: boolean): Promise<void> {
    const account = getAddress(request.account);
    const amount = BigInt(request.amount);
    if (request.kind === 'LOCK') {
      const balance = available.get(account) ?? 0n;
      if (balance < amount) {
        order.status = 'FAILED';
        order.reason = 'INSUFFICIENT_FUNDS';
      } else {
        available.set(account, balance - amount);
        frozen += amount;
      }
    }
    if (order.status !== 'FAILED') {
      try {
        order.txHash = await chain.submit(request.kind, account, amount, request.bankRef);
        order.status = 'CONFIRMED';
        if (request.kind === 'PAYOUT') {
          frozen -= amount;
          available.set(account, (available.get(account) ?? 0n) + amount);
        }
      } catch (error) {
        order.status = 'FAILED';
        order.reason = error instanceof Error ? error.message : String(error);
        if (request.kind === 'LOCK') {
          frozen -= amount;
          available.set(account, (available.get(account) ?? 0n) + amount);
        }
      }
    }
    const event = {
      idempotencyKey: request.idempotencyKey,
      orderId: order.orderId,
      kind: request.kind,
      status: order.status,
      txHash: order.txHash,
      reason: order.reason,
    };
    for (let delivery = 0; delivery < (duplicate ? 2 : 1); delivery += 1) {
      await callback('/internal/bank/events', event).catch((error: unknown) => {
        log({
          level: 'error',
          message: 'Không báo được kết quả lệnh cho API; API hỏi lại qua GET /bank/orders',
          orderId: order.orderId,
          error: String(error),
        });
      });
    }
  }

  const view = (order: Order) => ({
    orderId: order.orderId,
    status: order.status,
    txHash: order.txHash,
    reason: order.reason,
  });

  return [
    {
      method: 'POST',
      pattern: '/bank/accounts',
      group: 'bank',
      access: 'hmac',
      handle: (request) => {
        const { account, available: amount } = parseJson(accountSchema, request);
        available.set(getAddress(account), BigInt(amount));
        return { status: 200, json: { account: getAddress(account), available: amount } };
      },
    },
    {
      method: 'POST',
      pattern: '/bank/orders',
      group: 'bank',
      access: 'hmac',
      handle: (request) => {
        const order = parseJson(orderSchema, request);
        const fingerprint = JSON.stringify({ ...order, account: getAddress(order.account) });
        const existing = orders.get(order.idempotencyKey);
        if (existing) {
          if (existing.request !== fingerprint)
            throw new HttpError(
              409,
              'IDEMPOTENCY_CONFLICT',
              'Khóa idempotency đã dùng cho lệnh khác',
            );
          return { status: 200, json: view(existing) };
        }
        const created: Order = {
          request: fingerprint,
          orderId: `DEMO-LENH-${String(orders.size + 1).padStart(6, '0')}`,
          status: 'ACCEPTED',
          txHash: null,
          reason: null,
        };
        orders.set(order.idempotencyKey, created);
        queue = queue.then(() => execute(created, order, request.duplicate));
        return { status: 202, json: view(created) };
      },
    },
    {
      method: 'GET',
      pattern: '/bank/orders/:idempotencyKey',
      group: 'bank',
      access: 'hmac',
      handle: ({ params }) => {
        const order = orders.get(params.idempotencyKey ?? '');
        if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Không có lệnh với khóa này');
        return { status: 200, json: view(order) };
      },
    },
    {
      method: 'GET',
      pattern: '/bank/summary',
      group: 'bank',
      access: 'hmac',
      handle: async () => {
        await queue;
        return {
          status: 200,
          json: {
            frozen: frozen.toString(),
            receipts: (await chain.receiptsInCirculation()).toString(),
          },
        };
      },
    },
  ];
}
