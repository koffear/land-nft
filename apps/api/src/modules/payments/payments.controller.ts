import { lockInstructionSchema } from '@land/domain';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import { Authenticated, CurrentUser, Hmac } from '../../core/access.js';
import type { Principal } from '../../core/request.js';
import { PaymentsService } from './payments.service.js';

const bankEventSchema = z.object({
  idempotencyKey: z.string().min(1),
  orderId: z.string(),
  kind: z.enum(['LOCK', 'PAYOUT']),
  status: z.enum(['ACCEPTED', 'CONFIRMED', 'FAILED']),
  txHash: z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/)
    .nullable(),
  reason: z.string().nullable(),
});

@Controller()
export class PaymentsController {
  constructor(@Inject(PaymentsService) private readonly payments: PaymentsService) {}

  /** Banks are public bodies; the person picks where their money is frozen. */
  @Get('banks')
  @Authenticated()
  banks() {
    return this.payments.banks();
  }

  @Post('deals/:id/lock-instructions')
  @Authenticated()
  lock(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: lockInstructionSchema }) body: z.infer<typeof lockInstructionSchema>,
  ) {
    return this.payments.requestLock(principal, id, body);
  }

  @Post('internal/bank/events')
  @Hmac()
  @HttpCode(200)
  async bankEvent(@Body({ schema: bankEventSchema }) body: z.infer<typeof bankEventSchema>) {
    return { applied: await this.payments.applyBankEvent(body) };
  }
}
