import http from 'node:http';
import { app } from './app';
import { env } from './config/env';
import { logger } from './utils/logger';

const server = http.createServer(app);

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'Backend server listening');
});
