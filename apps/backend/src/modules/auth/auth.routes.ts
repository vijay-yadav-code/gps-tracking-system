import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { requireAuth } from '../../middlewares/auth';
import { validateBody } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { loginHandler, logoutHandler, meHandler } from './auth.controller';
import { loginSchema } from './auth.schema';

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.LOGIN_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many login attempts, please try again later',
      },
    });
  },
});

const router = Router();

router.post(
  '/login',
  loginRateLimiter,
  validateBody(loginSchema),
  asyncHandler(loginHandler)
);
router.post('/logout', requireAuth, asyncHandler(logoutHandler));
router.get('/me', requireAuth, asyncHandler(meHandler));

export default router;
