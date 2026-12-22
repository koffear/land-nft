import { Module } from '@nestjs/common';
import { DealsModule } from '../deals/deals.module.js';
import { OutboxWorker } from './outbox.worker.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsRepository } from './payments.repository.js';
import { PaymentsService } from './payments.service.js';

@Module({
  imports: [DealsModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, PaymentsRepository, OutboxWorker],
})
export class PaymentsModule {}
