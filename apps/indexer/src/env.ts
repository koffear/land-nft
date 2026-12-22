import { LOCAL_CHAIN_ID } from '@land/chain';
import { z } from 'zod';

/** Sepolia needs a few confirmations before an event is treated as final (prompt 8.5). */
const PUBLIC_MIN_CONFIRMATIONS = 3;

const schema = z
  .object({
    DATABASE_URL: z.url(),
    RPC_URL: z.url(),
    CHAIN_ID: z.coerce.number().int().positive(),
    INDEXER_CONFIRMATIONS: z.coerce.number().int().min(0),
    INDEXER_POLL_INTERVAL_MS: z.coerce.number().int().positive(),
    INDEXER_RECONCILE_INTERVAL_MS: z.coerce.number().int().positive(),
  })
  .refine(
    (env) =>
      env.CHAIN_ID === LOCAL_CHAIN_ID || env.INDEXER_CONFIRMATIONS >= PUBLIC_MIN_CONFIRMATIONS,
    {
      error: `INDEXER_CONFIRMATIONS phải từ ${PUBLIC_MIN_CONFIRMATIONS} trở lên ngoài mạng cục bộ`,
      path: ['INDEXER_CONFIRMATIONS'],
    },
  );

export type IndexerEnv = z.infer<typeof schema>;

export function readEnv(source: NodeJS.ProcessEnv): IndexerEnv {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Biến môi trường của indexer không hợp lệ:\n${names.join('\n')}`);
  }
  return parsed.data;
}
