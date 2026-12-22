import {
  cursorQuerySchema,
  dealCreateSchema,
  dealTxSchema,
  eligibilitySchema,
  mortgageReleaseSchema,
} from '@land/domain';
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { z } from 'zod';
import { Authenticated, CurrentUser, Roles } from '../../core/access.js';
import type { ApiRequest, Principal } from '../../core/request.js';
import { DealTxService } from './deal-tx.service.js';
import { DealsService } from './deals.service.js';

@Controller('deals')
export class DealsController {
  constructor(
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(DealTxService) private readonly tx: DealTxService,
  ) {}

  @Post('eligibility-check')
  @Authenticated()
  eligibility(
    @CurrentUser() principal: Principal,
    @Body({ schema: eligibilitySchema }) body: z.infer<typeof eligibilitySchema>,
  ) {
    return this.deals.eligibility(principal, body);
  }

  @Post()
  @Authenticated()
  create(
    @CurrentUser() principal: Principal,
    @Body({ schema: dealCreateSchema }) body: z.infer<typeof dealCreateSchema>,
  ) {
    return this.deals.create(principal, body);
  }

  @Get()
  @Authenticated()
  list(
    @CurrentUser() principal: Principal,
    @Query({ schema: cursorQuerySchema }) query: z.infer<typeof cursorQuerySchema>,
  ) {
    return this.deals.list(principal, query);
  }

  @Get(':id')
  @Authenticated()
  detail(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: ApiRequest,
  ) {
    return this.deals.detail(principal, id, request.ip);
  }

  @Post(':id/tx-requests')
  @Authenticated()
  txRequest(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: dealTxSchema }) body: z.infer<typeof dealTxSchema>,
  ) {
    return this.tx.prepare(principal, id, body);
  }

  @Post(':id/mortgage-release')
  @Roles('BANK_OPS')
  mortgageRelease(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: mortgageReleaseSchema }) body: z.infer<typeof mortgageReleaseSchema>,
  ) {
    return this.tx.mortgageRelease(principal, id, body);
  }
}
