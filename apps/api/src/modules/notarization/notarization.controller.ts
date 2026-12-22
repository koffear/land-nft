import { notarialCancellationSchema, notarizationSchema } from '@land/domain';
import { Body, Controller, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../core/access.js';
import type { Principal } from '../../core/request.js';
import { NotarizationService } from './notarization.service.js';

@Controller('deals/:id')
export class NotarizationController {
  constructor(@Inject(NotarizationService) private readonly notarization: NotarizationService) {}

  @Post('notarization')
  @Roles('NOTARY')
  notarize(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: notarizationSchema }) body: z.infer<typeof notarizationSchema>,
  ) {
    return this.notarization.notarize(principal, id, body);
  }

  @Post('notarial-cancellation')
  @Roles('NOTARY')
  cancel(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: notarialCancellationSchema }) body: z.infer<typeof notarialCancellationSchema>,
  ) {
    return this.notarization.cancel(principal, id, body);
  }
}
