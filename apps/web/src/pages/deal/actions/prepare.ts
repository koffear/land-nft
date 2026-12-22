import type { z } from 'zod';
import type { dealTxSchema } from '@land/domain';
import { api } from '../../../api/client.js';

export const dealTx = (dealId: string, body: z.input<typeof dealTxSchema>) => () =>
  api('POST /deals/:id/tx-requests', { params: { id: dealId }, body });
