import { z } from 'zod';

export const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
export const MAX_STALE_MS = 24 * 60 * 60 * 1000;

export const ingestLocationSchema = z.object({
  driverId: z.string().trim().min(1, 'driverId is required'),
  bookingId: z.string().trim().min(1, 'bookingId is required'),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().min(0).nullish(),
  heading: z.number().finite().min(0).max(360).nullish(),
  speed: z.number().finite().min(0).nullish(),
  recordedAt: z.iso
    .datetime({ offset: true })
    .superRefine((value, ctx) => {
      const recordedMs = Date.parse(value);
      if (Number.isNaN(recordedMs)) {
        ctx.addIssue({
          code: 'custom',
          message: 'recordedAt must be a valid ISO datetime',
        });
        return;
      }

      const now = Date.now();
      if (recordedMs - now > MAX_FUTURE_SKEW_MS) {
        ctx.addIssue({
          code: 'custom',
          message: 'recordedAt cannot be more than 5 minutes in the future',
        });
      } else if (now - recordedMs > MAX_STALE_MS) {
        ctx.addIssue({
          code: 'custom',
          message: 'recordedAt cannot be older than 24 hours',
        });
      }
    }),
});

export type IngestLocationInput = z.infer<typeof ingestLocationSchema>;

export const locationHistoryQuerySchema = z.object({
  bookingId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
});

export type LocationHistoryQuery = z.infer<typeof locationHistoryQuerySchema>;
