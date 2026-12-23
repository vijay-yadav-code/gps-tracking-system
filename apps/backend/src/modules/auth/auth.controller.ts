import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import type { LoginInput } from './auth.schema';
import * as authService from './auth.service';

export async function loginHandler(req: Request, res: Response) {
  const { email, password } = req.body as LoginInput;
  const result = await authService.login(email, password);
  res.status(200).json(result);
}

export async function logoutHandler(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  const result = await authService.logout(req.user);
  res.status(200).json(result);
}

export async function meHandler(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  const result = await authService.getMe(req.user.id);
  res.status(200).json(result);
}
