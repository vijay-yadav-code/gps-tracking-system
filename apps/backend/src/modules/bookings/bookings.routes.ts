import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  completeBookingHandler,
  listBookingsHandler,
  startBookingHandler,
} from './bookings.controller';

const router = Router();

router.get('/', requireAuth, requireRole('dispatcher'), asyncHandler(listBookingsHandler));
router.post('/:id/start', requireAuth, requireRole('driver'), asyncHandler(startBookingHandler));
router.post('/:id/complete', requireAuth, requireRole('driver'), asyncHandler(completeBookingHandler));

export default router;
