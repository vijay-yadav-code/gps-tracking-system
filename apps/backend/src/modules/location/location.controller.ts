import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import type { IngestLocationInput } from './location.schema';
import * as locationService from './location.service';

export async function ingestLocationHandler(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  const input = req.body as IngestLocationInput;
  const result = await locationService.ingestLocation(input, req.user);
  res.status(result.statusCode).json(result.body);
}
