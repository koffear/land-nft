import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module.js';
import { RestrictionsController } from './restrictions.controller.js';
import { RestrictionsRepository } from './restrictions.repository.js';
import { RestrictionsService } from './restrictions.service.js';

@Module({
  imports: [DocumentsModule],
  controllers: [RestrictionsController],
  providers: [RestrictionsService, RestrictionsRepository],
})
export class RestrictionsModule {}
