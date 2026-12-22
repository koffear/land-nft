import { shareGrantSchema } from '@land/domain';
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
  Req,
} from '@nestjs/common';
import type { z } from 'zod';
import { Authenticated, CurrentUser } from '../../core/access.js';
import type { ApiRequest, Principal } from '../../core/request.js';
import { SharingService } from './sharing.service.js';

@Controller()
export class SharingController {
  constructor(@Inject(SharingService) private readonly sharing: SharingService) {}

  @Post('parcels/:id/share-grants')
  @Authenticated()
  create(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: shareGrantSchema }) body: z.infer<typeof shareGrantSchema>,
  ) {
    return this.sharing.create(principal, id, body);
  }

  @Delete('share-grants/:id')
  @Authenticated()
  @HttpCode(204)
  revoke(@CurrentUser() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.sharing.revoke(principal, id);
  }

  @Get('share/:token')
  @Authenticated()
  view(
    @CurrentUser() principal: Principal,
    @Param('token') token: string,
    @Req() request: ApiRequest,
  ) {
    return this.sharing.view(principal, token, request.ip);
  }
}
