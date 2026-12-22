import { disputeSchema, rulingSchema } from '@land/domain';
import { Body, Controller, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { z } from 'zod';
import { Authenticated, CurrentUser, Roles } from '../../core/access.js';
import type { Principal } from '../../core/request.js';
import { DisputesService } from './disputes.service.js';

@Controller()
export class DisputesController {
  constructor(@Inject(DisputesService) private readonly disputes: DisputesService) {}

  @Post('deals/:id/disputes')
  @Authenticated()
  open(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: disputeSchema }) body: z.infer<typeof disputeSchema>,
  ) {
    return this.disputes.open(principal, id, body.claimDocId);
  }

  @Post('disputes/:id/ruling')
  @Roles('ARBITER')
  ruling(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: rulingSchema }) body: z.infer<typeof rulingSchema>,
  ) {
    return this.disputes.ruling(principal, id, body);
  }
}
