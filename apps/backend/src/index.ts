import http from 'node:http';
import { app } from './app';
import { env } from './config/env';
import { initSocket } from './realtime/socket';
import { logger } from './utils/logger';

const server = http.createServer(app);
initSocket(server);

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'Backend server listening');
});
