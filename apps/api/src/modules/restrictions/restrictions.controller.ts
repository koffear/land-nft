import { liftSchema, mortgageSchema, restrictionSchema } from '@land/domain';
import { Body, Controller, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../core/access.js';
import type { Principal } from '../../core/request.js';
import { RestrictionsService } from './restrictions.service.js';

@Controller()
export class RestrictionsController {
  constructor(@Inject(RestrictionsService) private readonly restrictions: RestrictionsService) {}

  @Post('parcels/:id/restrictions')
  @Roles('ENFORCER')
  impose(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: restrictionSchema }) body: z.infer<typeof restrictionSchema>,
  ) {
    return this.restrictions.impose(principal, id, body);
  }

  @Post('restrictions/:id/lift')
  @Roles('ENFORCER')
  lift(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: liftSchema }) body: z.infer<typeof liftSchema>,
  ) {
    return this.restrictions.lift(principal, id, body.liftDocId);
  }

  @Post('parcels/:id/mortgages')
  @Roles('ENFORCER')
  mortgage(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: mortgageSchema }) body: z.infer<typeof mortgageSchema>,
  ) {
    return this.restrictions.registerMortgage(principal, id, body);
  }

  @Post('mortgages/:id/release')
  @Roles('ENFORCER')
  release(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: liftSchema }) body: z.infer<typeof liftSchema>,
  ) {
    return this.restrictions.releaseMortgage(principal, id, body.liftDocId);
  }
}
