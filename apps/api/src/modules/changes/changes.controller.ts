import { changeDecisionSchema, changeRequestSchema } from '@land/domain';
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Roles } from '../../core/access.js';
import type { Principal } from '../../core/request.js';
import { ChangesService } from './changes.service.js';

const listSchema = z.object({ status: z.enum(['DRAFT', 'SUBMITTED']).optional() });

@Controller('change-requests')
export class ChangesController {
  constructor(@Inject(ChangesService) private readonly changes: ChangesService) {}

  @Get()
  @Roles('LAND_OFFICER', 'LAND_APPROVER')
  list(@Query({ schema: listSchema }) query: z.infer<typeof listSchema>) {
    return this.changes.list(query.status);
  }

  @Post()
  @Roles('LAND_OFFICER')
  create(
    @CurrentUser() principal: Principal,
    @Body({ schema: changeRequestSchema }) body: z.infer<typeof changeRequestSchema>,
  ) {
    return this.changes.create(principal, body);
  }

  @Post(':id/submit-tx')
  @Roles('LAND_OFFICER')
  submit(@CurrentUser() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.changes.submitTx(principal, id);
  }

  @Post(':id/decision-tx')
  @Roles('LAND_APPROVER')
  decide(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: changeDecisionSchema }) body: z.infer<typeof changeDecisionSchema>,
  ) {
    return this.changes.decisionTx(principal, id, body);
  }
}
