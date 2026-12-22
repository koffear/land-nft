import { LOCAL_CHAIN_ID } from '@land/chain';
import type { Hex } from 'viem';
import { z } from 'zod';

const schema = z
  .object({
    RPC_URL: z.url(),
    CHAIN_ID: z.coerce.number().int().positive(),
    GATEWAY_PORT: z.coerce.number().int().positive(),
    GATEWAY_HMAC_SECRET: z.string().min(32),
    GATEWAY_CALLBACK_URL: z.url(),
    GATEWAY_VNEID_REDIRECT_URL: z.url(),
    GATEWAY_BANK_PRIVATE_KEY: z.custom<Hex>(
      (value) => typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value),
    ),
    GATEWAY_FAULTS_ENABLED: z.enum(['true', 'false']).transform((value) => value === 'true'),
  })
  .refine((env) => !env.GATEWAY_FAULTS_ENABLED || env.CHAIN_ID === LOCAL_CHAIN_ID, {
    error: 'GATEWAY_FAULTS_ENABLED chỉ được bật trên mạng cục bộ',
    path: ['GATEWAY_FAULTS_ENABLED'],
  });

export type GatewayEnv = z.infer<typeof schema>;

export function readEnv(source: NodeJS.ProcessEnv): GatewayEnv {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Biến môi trường của mock-gateway không hợp lệ:\n${names.join('\n')}`);
  }
  return parsed.data;
}
