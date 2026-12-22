import { Module } from '@nestjs/common';
import { AmlController } from './aml.controller.js';
import { AmlRepository } from './aml.repository.js';
import { AmlService } from './aml.service.js';

@Module({
  controllers: [AmlController],
  providers: [AmlService, AmlRepository],
  exports: [AmlService],
})
export class AmlModule {}
