import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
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

const locationRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.LOCATION_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.driverId ?? req.ip ?? 'unknown',
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Location update rate limit exceeded',
      },
    });
  },
});

const router = Router();

router.post(
  '/drivers/location',
  requireAuth,
  locationRateLimiter,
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
