import { z } from 'zod';

const schema = z.object({
  VITE_API_URL: z.url(),
  VITE_CHAIN_ID: z.coerce.number().int().positive(),
  VITE_RPC_URL: z.url(),
  VITE_DEMO_MODE: z.enum(['true', 'false']).default('false'),
});

const parsed = schema.safeParse(import.meta.env);
if (!parsed.success) {
  const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
  throw new Error(`Thiếu hoặc sai biến môi trường của web: ${names}`);
}

export const env = parsed.data;
