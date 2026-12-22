import { Module } from '@nestjs/common';
import { AmlModule } from '../aml/aml.module.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { DealTxService } from './deal-tx.service.js';
import { DealsController } from './deals.controller.js';
import { DealsRepository } from './deals.repository.js';
import { DealsService } from './deals.service.js';

@Module({
  imports: [DocumentsModule, AmlModule],
  controllers: [DealsController],
  providers: [DealsService, DealTxService, DealsRepository],
  exports: [DealsService, DealsRepository],
})
export class DealsModule {}
