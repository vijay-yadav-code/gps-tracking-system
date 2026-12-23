import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { bookingIdParamSchema } from './bookings.schema';
import * as bookingsService from './bookings.service';

export async function listBookingsHandler(_req: Request, res: Response) {
  const result = await bookingsService.listBookings();
  res.status(200).json(result);
}

export async function startBookingHandler(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  const parsed = bookingIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid booking id', {
      issues: parsed.error.issues,
    });
  }
  const result = await bookingsService.startBooking(parsed.data.id, req.user);
  res.status(200).json(result);
}

export async function completeBookingHandler(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  const parsed = bookingIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid booking id', {
      issues: parsed.error.issues,
    });
  }
  const result = await bookingsService.completeBooking(parsed.data.id, req.user);
  res.status(200).json(result);
}
