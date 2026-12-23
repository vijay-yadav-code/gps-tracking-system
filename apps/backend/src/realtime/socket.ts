import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { socketAuth } from './socketAuth';

let io: Server | null = null;

export function initSocket(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN,
      credentials: true,
    },
  });

  io.use(socketAuth);

  io.on('connection', (socket) => {
    socket.join('dispatchers');
    logger.info(
      { socketId: socket.id, userId: socket.data.user?.id },
      'Dispatcher socket connected'
    );

    socket.on('disconnect', (reason) => {
      logger.info({ socketId: socket.id, reason }, 'Dispatcher socket disconnected');
    });
  });

  return io;
}

export function getIO(): Server | null {
  return io;
}
