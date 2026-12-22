import { cursorQuerySchema } from '@land/domain';
import { Controller, Get, Inject, Query } from '@nestjs/common';
import type { z } from 'zod';
import { Roles } from '../../core/access.js';
import { AmlService } from './aml.service.js';

@Controller('admin/aml-alerts')
export class AmlController {
  constructor(@Inject(AmlService) private readonly aml: AmlService) {}

  @Get()
  @Roles('AUDITOR')
  list(@Query({ schema: cursorQuerySchema }) query: z.infer<typeof cursorQuerySchema>) {
    return this.aml.list(query);
  }
}
