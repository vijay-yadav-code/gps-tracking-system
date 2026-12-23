import { z } from 'zod';

export const bookingIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export type BookingIdParam = z.infer<typeof bookingIdParamSchema>;
