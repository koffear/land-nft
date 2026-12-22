import { LOCAL_CHAIN_ID } from '@land/chain';
import { z } from 'zod';

const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

const schema = z
  .object({
    API_PORT: z.coerce.number().int().positive(),
    API_PUBLIC_URL: z.url(),
    WEB_ORIGIN: z.url(),
    DATABASE_URL: z.url(),
    RPC_URL: z.url(),
    CHAIN_ID: z.coerce.number().int().positive(),
    IPFS_API_URL: z.url(),
    GATEWAY_URL: z.url(),
    GATEWAY_HMAC_SECRET: z.string().min(32),
    // 32 random bytes, hex: wraps per-file keys and encrypts personal data columns (prompt 9.4).
    API_MASTER_KEY: z.string().regex(/^[0-9a-f]{64}$/),
    FEATURE_LISTINGS: flag,
    // Off only for automated tests on the local chain, where every client shares 127.0.0.1.
    API_RATE_LIMITS: flag,
  })
  .refine((env) => env.CHAIN_ID === LOCAL_CHAIN_ID || env.API_PUBLIC_URL.startsWith('https://'), {
    error: 'API_PUBLIC_URL phải dùng https ngoài mạng cục bộ',
    path: ['API_PUBLIC_URL'],
  })
  .refine((env) => env.CHAIN_ID === LOCAL_CHAIN_ID || env.API_RATE_LIMITS, {
    error: 'Giới hạn tần suất chỉ được tắt trên chuỗi cục bộ',
    path: ['API_RATE_LIMITS'],
  });

export type ApiEnv = z.infer<typeof schema>;

export function readEnv(source: NodeJS.ProcessEnv): ApiEnv {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Biến môi trường của api không hợp lệ:\n${names.join('\n')}`);
  }
  return parsed.data;
}
