import { Module } from '@nestjs/common';
import { DealsModule } from '../deals/deals.module.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { DisputesController } from './disputes.controller.js';
import { DisputesRepository } from './disputes.repository.js';
import { DisputesService } from './disputes.service.js';

@Module({
  imports: [DealsModule, DocumentsModule],
  controllers: [DisputesController],
  providers: [DisputesService, DisputesRepository],
})
export class DisputesModule {}
