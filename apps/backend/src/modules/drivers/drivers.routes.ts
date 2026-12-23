import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { asyncHandler } from '../../utils/asyncHandler';
import { getMyActiveBookingHandler } from './drivers.controller';

const router = Router();

router.get(
  '/me/active-booking',
  requireAuth,
  requireRole('driver'),
  asyncHandler(getMyActiveBookingHandler)
);

export default router;
