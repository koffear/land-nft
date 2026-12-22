import { dataRequestSchema } from '@land/domain';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import type { z } from 'zod';
import { Authenticated, CurrentUser } from '../../core/access.js';
import type { Principal } from '../../core/request.js';
import { PrivacyService } from './privacy.service.js';

@Controller('me')
export class PrivacyController {
  constructor(@Inject(PrivacyService) private readonly privacy: PrivacyService) {}

  @Get('consents')
  @Authenticated()
  consents(@CurrentUser() principal: Principal) {
    return this.privacy.consents(principal);
  }

  @Delete('consents/:id')
  @Authenticated()
  @HttpCode(204)
  withdraw(@CurrentUser() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.privacy.withdraw(principal, id);
  }

  @Post('data-requests')
  @Authenticated()
  request(
    @CurrentUser() principal: Principal,
    @Body({ schema: dataRequestSchema }) body: z.infer<typeof dataRequestSchema>,
  ) {
    return this.privacy.request(principal, body.kind);
  }
}
