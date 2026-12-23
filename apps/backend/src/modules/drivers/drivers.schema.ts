import { z } from 'zod';

export const driverIdParamSchema = z.object({
  driverId: z.string().trim().min(1),
});

export type DriverIdParam = z.infer<typeof driverIdParamSchema>;
