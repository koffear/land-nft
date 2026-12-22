import { z } from 'zod';

export const HOLDING_FORMS = ['SOLE', 'JOINT', 'SHARED'] as const;

/** Who holds the parcel after a change; shares are decimal strings and must sum to 1 for SHARED. */
export const holdingSchema = z
  .object({
    form: z.enum(HOLDING_FORMS),
    holders: z
      .array(
        z.object({
          partyId: z.uuid(),
          share: z
            .string()
            .regex(/^(0\.\d{1,9}|1(\.0{1,9})?)$/)
            .optional(),
          representative: z.boolean(),
        }),
      )
      .min(1),
  })
  .refine((holding) => holding.holders.filter((holder) => holder.representative).length === 1, {
    error: 'Cần đúng một người đại diện',
  })
  .refine((holding) => holding.form !== 'SOLE' || holding.holders.length === 1, {
    error: 'Sử dụng riêng chỉ có một người',
  })
  .refine(
    (holding) =>
      holding.holders.every(
        (holder) => (holding.form === 'SHARED') === (holder.share !== undefined),
      ),
    {
      error: 'Chỉ sử dụng chung theo phần mới ghi phần quyền',
    },
  );

export type Holding = z.infer<typeof holdingSchema>;

/** `change_requests.payload`: what the indexer applies when the change is approved on chain. */
export const changePayloadSchema = z.object({
  holding: holdingSchema.optional(),
  lineage: z
    .object({ changeType: z.enum(['SPLIT', 'MERGE']), childParcelIds: z.array(z.uuid()).min(1) })
    .optional(),
});

export type ChangePayload = z.infer<typeof changePayloadSchema>;
