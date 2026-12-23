import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { requestLogger } from './middlewares/requestLogger';
import authRoutes from './modules/auth/auth.routes';
import bookingsRoutes from './modules/bookings/bookings.routes';
import driversRoutes from './modules/drivers/drivers.routes';
import locationRoutes from './modules/location/location.routes';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    })
  );
  app.use(express.json());
  app.use(requestLogger);

  app.get('/api/v1/health', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/drivers', driversRoutes);
  app.use('/api/v1/bookings', bookingsRoutes);
  app.use('/api/v1', locationRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
export default app;
