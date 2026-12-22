import { cursorQuerySchema } from '@land/domain';
import { Controller, Get, Inject, Param, ParseUUIDPipe, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Authenticated, CurrentUser, Public, Roles } from '../../core/access.js';
import type { ApiRequest, Principal } from '../../core/request.js';
import { ParcelsService } from './parcels.service.js';

const searchSchema = cursorQuerySchema.extend({ q: z.string().max(64).optional() });

@Controller()
export class ParcelsController {
  constructor(@Inject(ParcelsService) private readonly parcels: ParcelsService) {}

  @Get('public/parcels')
  @Public()
  search(@Query({ schema: searchSchema }) query: z.infer<typeof searchSchema>) {
    return this.parcels.search(query);
  }

  @Get('public/parcels/:code')
  @Public()
  publicDetail(@Param('code') code: string) {
    return this.parcels.publicDetail(code);
  }

  @Get('public/parcels/:code/verify')
  @Public()
  verify(@Param('code') code: string) {
    return this.parcels.verify(code);
  }

  @Get('parcels/mine')
  @Authenticated()
  mine(@CurrentUser() principal: Principal) {
    return this.parcels.mine(principal);
  }

  @Get('staff/parcels/:code')
  @Roles('ENFORCER', 'LAND_OFFICER', 'LAND_APPROVER')
  staffDetail(
    @CurrentUser() principal: Principal,
    @Param('code') code: string,
    @Req() request: ApiRequest,
  ) {
    return this.parcels.staffDetail(principal, code, request.ip);
  }

  @Get('parcels/:id')
  @Authenticated()
  detail(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: ApiRequest,
  ) {
    return this.parcels.detail(principal, id, request.ip);
  }
}
