import { Controller, Get, Inject, Param } from '@nestjs/common';
import { z } from 'zod';
import { Authenticated } from '../../core/access.js';
import { TxService } from './tx.service.js';

const hashSchema = z.object({
  hash: z.custom<`0x${string}`>(
    (value) => typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value),
    'Mã giao dịch không hợp lệ',
  ),
});

@Controller('tx')
export class TxController {
  constructor(@Inject(TxService) private readonly tx: TxService) {}

  @Get(':hash')
  @Authenticated()
  status(@Param({ schema: hashSchema }) params: z.infer<typeof hashSchema>) {
    return this.tx.status(params.hash);
  }
}
