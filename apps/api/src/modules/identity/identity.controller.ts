import { walletRecoveryAdvanceSchema, walletRecoverySchema } from '@land/domain';
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import type { Hex } from 'viem';
import type { z } from 'zod';
import { Authenticated, CurrentUser, Roles } from '../../core/access.js';
import type { ApiRequest, Principal } from '../../core/request.js';
import { IdentityService } from './identity.service.js';

@Controller()
export class IdentityController {
  constructor(@Inject(IdentityService) private readonly identity: IdentityService) {}

  @Get('identities/pending')
  @Roles('LAND_OFFICER')
  pending(@CurrentUser() principal: Principal, @Req() request: ApiRequest) {
    return this.identity.pending(principal, request.ip);
  }

  @Post('identities/:id/register-tx')
  @Roles('LAND_OFFICER')
  registerTx(@CurrentUser() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.identity.registerTx(principal, id);
  }

  @Get('wallets/recoveries')
  @Authenticated()
  recoveries(@CurrentUser() principal: Principal, @Req() request: ApiRequest) {
    return this.identity.recoveries(principal, request.ip);
  }

  @Post('wallets/recovery')
  @Authenticated()
  recovery(
    @CurrentUser() principal: Principal,
    @Body({ schema: walletRecoverySchema }) body: z.infer<typeof walletRecoverySchema>,
  ) {
    return this.identity.requestRecovery(principal, { ...body, signature: body.signature as Hex });
  }

  @Post('wallets/recovery/:id/advance')
  @Authenticated()
  advance(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: walletRecoveryAdvanceSchema })
    body: z.infer<typeof walletRecoveryAdvanceSchema>,
  ) {
    return this.identity.advanceRecovery(principal, id, body.action);
  }
}
