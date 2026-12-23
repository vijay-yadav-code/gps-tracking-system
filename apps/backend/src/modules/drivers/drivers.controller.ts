import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import * as driversService from './drivers.service';

export async function getMyActiveBookingHandler(req: Request, res: Response) {
  if (!req.user?.driverId) {
    throw new AppError(403, 'FORBIDDEN', 'Driver profile required');
  }
  const result = await driversService.getActiveBookingForDriver(req.user.driverId);
  res.status(200).json(result);
}
