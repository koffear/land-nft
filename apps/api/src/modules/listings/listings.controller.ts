import { cursorQuerySchema, listingSchema, listingUpdateSchema } from '@land/domain';
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import { Authenticated, CurrentUser, Public } from '../../core/access.js';
import type { Principal } from '../../core/request.js';
import { ListingsService } from './listings.service.js';

@Controller('listings')
export class ListingsController {
  constructor(@Inject(ListingsService) private readonly listings: ListingsService) {}

  @Get()
  @Public()
  list(@Query({ schema: cursorQuerySchema }) query: z.infer<typeof cursorQuerySchema>) {
    return this.listings.list(query);
  }

  @Post()
  @Authenticated()
  create(
    @CurrentUser() principal: Principal,
    @Body({ schema: listingSchema }) body: z.infer<typeof listingSchema>,
  ) {
    return this.listings.create(principal, body);
  }

  @Patch(':id')
  @Authenticated()
  update(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: listingUpdateSchema }) body: z.infer<typeof listingUpdateSchema>,
  ) {
    return this.listings.update(principal, id, body.status);
  }
}
