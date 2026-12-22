import { Module } from '@nestjs/common';
import { DealsModule } from '../deals/deals.module.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { RegistrationController } from './registration.controller.js';
import { RegistrationRepository } from './registration.repository.js';
import { RegistrationService } from './registration.service.js';

@Module({
  imports: [DealsModule, DocumentsModule],
  controllers: [RegistrationController],
  providers: [RegistrationService, RegistrationRepository],
})
export class RegistrationModule {}
