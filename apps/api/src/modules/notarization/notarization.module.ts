import { Module } from '@nestjs/common';
import { DealsModule } from '../deals/deals.module.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { NotarizationController } from './notarization.controller.js';
import { NotarizationRepository } from './notarization.repository.js';
import { NotarizationService } from './notarization.service.js';

@Module({
  imports: [DealsModule, DocumentsModule],
  controllers: [NotarizationController],
  providers: [NotarizationService, NotarizationRepository],
})
export class NotarizationModule {}
