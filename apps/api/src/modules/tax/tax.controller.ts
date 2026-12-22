import { taxNoticeSchema } from '@land/domain';
import { Body, Controller, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Hmac, Roles } from '../../core/access.js';
import type { Principal } from '../../core/request.js';
import { TaxService } from './tax.service.js';

const taxEventSchema = z.object({
  declarationId: z.string().min(1),
  noticeNo: z.string().min(1),
  issuedAt: z.string(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notices: z
    .array(
      z.object({
        obligation: z.enum(['PIT', 'REGISTRATION_FEE']),
        payerRole: z.enum(['SELLER', 'BUYER']),
        ruleCode: z.string(),
        amount: z.string().regex(/^\d+$/),
        exemptionReason: z.string().nullable(),
      }),
    )
    .length(2),
});

@Controller()
export class TaxController {
  constructor(@Inject(TaxService) private readonly tax: TaxService) {}

  @Post('deals/:id/tax-notices')
  @Roles('TAX_OFFICER')
  handle(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: taxNoticeSchema }) body: z.infer<typeof taxNoticeSchema>,
  ) {
    return this.tax.handle(principal, id, body);
  }

  @Post('internal/tax/events')
  @Hmac()
  @HttpCode(200)
  async receive(@Body({ schema: taxEventSchema }) body: z.infer<typeof taxEventSchema>) {
    await this.tax.receive(body);
    return { applied: true };
  }
}
