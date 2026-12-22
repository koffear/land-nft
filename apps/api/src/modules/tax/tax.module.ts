import { Module } from '@nestjs/common';
import { DealsModule } from '../deals/deals.module.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { TaxController } from './tax.controller.js';
import { TaxRepository } from './tax.repository.js';
import { TaxService } from './tax.service.js';

@Module({
  imports: [DealsModule, DocumentsModule],
  controllers: [TaxController],
  providers: [TaxService, TaxRepository],
})
export class TaxModule {}
