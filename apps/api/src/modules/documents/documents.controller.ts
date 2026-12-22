import { documentUploadSchema } from '@land/domain';
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import type { z } from 'zod';
import { Authenticated, CurrentUser } from '../../core/access.js';
import type { ApiRequest, Principal } from '../../core/request.js';
import { DocumentsService } from './documents.service.js';

@Controller('documents')
export class DocumentsController {
  constructor(@Inject(DocumentsService) private readonly documents: DocumentsService) {}

  @Post()
  @Authenticated()
  upload(
    @CurrentUser() principal: Principal,
    @Body({ schema: documentUploadSchema }) body: z.infer<typeof documentUploadSchema>,
  ) {
    return this.documents.upload(principal, body);
  }

  @Get(':id')
  @Authenticated()
  download(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: ApiRequest,
  ) {
    return this.documents.download(principal, id, request.ip);
  }
}
