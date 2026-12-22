import { Module } from '@nestjs/common';
import { TxController } from './tx.controller.js';
import { TxRepository } from './tx.repository.js';
import { TxService } from './tx.service.js';

@Module({ controllers: [TxController], providers: [TxService, TxRepository] })
export class TxModule {}
