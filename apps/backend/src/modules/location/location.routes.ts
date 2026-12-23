import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { ingestLocationHandler } from './location.controller';
import { ingestLocationSchema } from './location.schema';

const router = Router();

router.post(
  '/drivers/location',
  requireAuth,
  validateBody(ingestLocationSchema),
  requireRole('driver'),
  asyncHandler(ingestLocationHandler)
);

export default router;
