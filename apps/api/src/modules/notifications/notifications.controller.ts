import { cursorQuerySchema } from '@land/domain';
import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import { Authenticated, CurrentUser } from '../../core/access.js';
import type { Principal } from '../../core/request.js';
import { NotificationsService } from './notifications.service.js';

@Controller('notifications')
export class NotificationsController {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  @Get()
  @Authenticated()
  list(
    @CurrentUser() principal: Principal,
    @Query({ schema: cursorQuerySchema }) query: z.infer<typeof cursorQuerySchema>,
  ) {
    return this.notifications.list(principal, query);
  }

  @Post(':id/read')
  @Authenticated()
  @HttpCode(204)
  read(@CurrentUser() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markRead(principal, id);
  }
}
