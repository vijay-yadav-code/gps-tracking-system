import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { driverIdParamSchema } from '../drivers/drivers.schema';
import type { IngestLocationInput, LocationHistoryQuery } from './location.schema';
import * as locationService from './location.service';

export async function ingestLocationHandler(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  const input = req.body as IngestLocationInput;
  const result = await locationService.ingestLocation(input, req.user);
  res.status(result.statusCode).json(result.body);
}

export async function getDriverLocationHandler(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  const parsed = driverIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid driverId parameter', {
      issues: parsed.error.issues,
    });
  }
  const result = await locationService.getDriverLatestLocation(
    parsed.data.driverId,
    req.user
  );
  res.status(200).json(result);
}

export async function getDriverLocationHistoryHandler(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  const parsed = driverIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid driverId parameter', {
      issues: parsed.error.issues,
    });
  }
  const query = req.validatedQuery as LocationHistoryQuery;
  const result = await locationService.getDriverLocationHistory(
    parsed.data.driverId,
    query,
    req.user
  );
  res.status(200).json(result);
}

export async function getLiveDriversHandler(_req: Request, res: Response) {
  const result = await locationService.getLiveDrivers();
  res.status(200).json(result);
}
