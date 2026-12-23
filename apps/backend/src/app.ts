import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { env } from './config/env';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    })
  );
  app.use(express.json());

  app.get('/api/v1/health', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true });
  });

  return app;
}

export const app = createApp();
export default app;
