import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../utils/AppError';

export function validateBody<T>(schema: ZodType<T>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const input = req.body === undefined ? {} : req.body;
    const result = schema.safeParse(input);

    if (!result.success) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Invalid request body', {
          issues: result.error.issues,
        })
      );
    }

    req.body = result.data;
    next();
  };
}

export function validateQuery<T>(schema: ZodType<T>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.query);

    if (!result.success) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters', {
          issues: result.error.issues,
        })
      );
    }

    // Express 5 defines req.query as a read-only getter, so store parsed query separately.
    req.validatedQuery = result.data;
    next();
  };
}
