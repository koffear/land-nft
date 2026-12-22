import { Module } from '@nestjs/common';
import { ParcelsModule } from '../parcels/parcels.module.js';
import { SharingController } from './sharing.controller.js';
import { SharingRepository } from './sharing.repository.js';
import { SharingService } from './sharing.service.js';

@Module({
  imports: [ParcelsModule],
  controllers: [SharingController],
  providers: [SharingService, SharingRepository],
})
export class SharingModule {}
