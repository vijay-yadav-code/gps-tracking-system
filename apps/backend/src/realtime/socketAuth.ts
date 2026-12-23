import type { Socket } from 'socket.io';
import { verifyAccessToken } from '../middlewares/auth';
import { AppError } from '../utils/AppError';

export function socketAuth(socket: Socket, next: (err?: Error) => void) {
  const rawToken = socket.handshake.auth?.token;
  if (typeof rawToken !== 'string' || rawToken.trim().length === 0) {
    return next(new Error('UNAUTHORIZED'));
  }

  try {
    const user = verifyAccessToken(rawToken.trim());
    if (user.role !== 'dispatcher') {
      return next(new Error('FORBIDDEN'));
    }

    socket.data.user = user;
    return next();
  } catch (err) {
    if (err instanceof AppError && err.code === 'FORBIDDEN') {
      return next(new Error('FORBIDDEN'));
    }
    return next(new Error('UNAUTHORIZED'));
  }
}
