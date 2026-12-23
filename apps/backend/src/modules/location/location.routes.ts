import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { validateBody, validateQuery } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  getDriverLocationHandler,
  getDriverLocationHistoryHandler,
  getLiveDriversHandler,
  ingestLocationHandler,
} from './location.controller';
import {
  ingestLocationSchema,
  locationHistoryQuerySchema,
} from './location.schema';

const router = Router();

router.post(
  '/drivers/location',
  requireAuth,
  validateBody(ingestLocationSchema),
  requireRole('driver'),
  asyncHandler(ingestLocationHandler)
);

router.get(
  '/drivers/:driverId/location',
  requireAuth,
  requireRole('driver', 'dispatcher'),
  asyncHandler(getDriverLocationHandler)
);

router.get(
  '/drivers/:driverId/location-history',
  requireAuth,
  requireRole('driver', 'dispatcher'),
  validateQuery(locationHistoryQuerySchema),
  asyncHandler(getDriverLocationHistoryHandler)
);

router.get(
  '/dispatch/live-drivers',
  requireAuth,
  requireRole('dispatcher'),
  asyncHandler(getLiveDriversHandler)
);

export default router;
