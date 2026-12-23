import type { NextFunction, Request, Response } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { env } from '../config/env';
import type { AuthUser } from '../types/express';
import { AppError } from '../utils/AppError';

interface TokenPayload extends JwtPayload {
  sub: string;
  role: 'driver' | 'dispatcher';
  name: string;
  driverId?: string;
  driverCode?: string;
}

export function verifyAccessToken(token: string): AuthUser {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as TokenPayload;
    if (
      !decoded ||
      typeof decoded.sub !== 'string' ||
      (decoded.role !== 'driver' && decoded.role !== 'dispatcher') ||
      typeof decoded.name !== 'string'
    ) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid token payload');
    }

    return {
      id: decoded.sub,
      role: decoded.role,
      name: decoded.name,
      ...(typeof decoded.driverId === 'string' ? { driverId: decoded.driverId } : {}),
      ...(typeof decoded.driverCode === 'string' ? { driverCode: decoded.driverCode } : {}),
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token');
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header'));
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Missing authentication token'));
  }

  req.user = verifyAccessToken(token);
  next();
}

export function requireRole(...roles: Array<'driver' | 'dispatcher'>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions'));
    }
    next();
  };
}
