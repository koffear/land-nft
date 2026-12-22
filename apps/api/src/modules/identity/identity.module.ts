import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module.js';
import { IdentityController } from './identity.controller.js';
import { IdentityRepository } from './identity.repository.js';
import { IdentityService } from './identity.service.js';

@Module({
  imports: [DocumentsModule],
  controllers: [IdentityController],
  providers: [IdentityService, IdentityRepository],
})
export class IdentityModule {}
