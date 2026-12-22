import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { z } from 'zod';
import { log } from '../../core/log.js';
import { BANK_GATEWAY, type BankGateway } from '../../gateways/ports.js';
import { PaymentsRepository } from './payments.repository.js';
import { PaymentsService } from './payments.service.js';

/** Bank orders are few; one second keeps the demo responsive without hammering the gateway. */
const POLL_INTERVAL_MS = 1000;

const argsSchema = z.object({
  kind: z.enum(['LOCK', 'PAYOUT']),
  account: z.custom<`0x${string}`>(
    (value) => typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value),
  ),
  amount: z.string().regex(/^[1-9]\d*$/),
  bankRef: z.custom<`0x${string}`>(
    (value) => typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value),
  ),
});

/** Only the mock bank signs on the server (rule 8): the API queues orders, mock-gateway signs them (prompt 8.5). */
@Injectable()
export class OutboxWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;

  constructor(
    @Inject(PaymentsService) private readonly payments: PaymentsService,
    @Inject(PaymentsRepository) private readonly repository: PaymentsRepository,
    @Inject(BANK_GATEWAY) private readonly bank: BankGateway,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => {
      this.running ??= this.tick()
        .catch((error: unknown) => {
          log('error', 'Vòng gửi lệnh ngân hàng lỗi', {
            error: error instanceof Error ? error.message : String(error),
          });
        })
        .finally(() => {
          this.running = undefined;
        });
    }, POLL_INTERVAL_MS);
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  /** Sends every queued order once; the same idempotency key on a retry can never make a second order. */
  async tick(): Promise<void> {
    await this.payments.schedulePayouts();
    await this.repository.failLocksOfClosedDeals();
    for (const order of await this.repository.pendingOrders()) {
      const args = argsSchema.parse(order.args);
      try {
        const reply = await this.bank.order({
          idempotencyKey: order.idempotency_key,
          kind: args.kind,
          account: args.account,
          amount: BigInt(args.amount),
          bankRef: args.bankRef,
        });
        await this.repository.markSent(order.idempotency_key, reply.txHash?.toLowerCase() ?? null);
        if (reply.status !== 'ACCEPTED')
          await this.payments.applyBankEvent({
            idempotencyKey: order.idempotency_key,
            status: reply.status,
            txHash: reply.txHash,
            reason: reply.reason,
          });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log('warn', 'Gửi lệnh ngân hàng thất bại, sẽ thử lại', {
          order: order.idempotency_key,
          attempt: order.attempts + 1,
          error: message,
        });
        await this.repository.markAttemptFailed(order.idempotency_key, order.attempts, message);
      }
    }
  }
}
