import { pool, withTransaction } from '../../db/pool';
import { emitDriverLocation, type BookingStatus } from '../../realtime/events';
import type { AuthUser } from '../../types/express';
import { AppError } from '../../utils/AppError';
import type { IngestLocationInput } from './location.schema';

interface DriverLookupRow {
  id: string;
  driver_code: string;
}

interface BookingLookupRow {
  id: string;
  booking_code: string;
  driver_id: string | null;
  status: BookingStatus;
}

export type IngestLocationResult =
  | {
      statusCode: 201;
      body: {
        accepted: true;
        appliedToLatest: boolean;
        id: number;
        recordedAt: string;
      };
    }
  | {
      statusCode: 200;
      body: {
        accepted: false;
        reason: 'duplicate';
      };
    };

export async function ingestLocation(
  input: IngestLocationInput,
  user: AuthUser
): Promise<IngestLocationResult> {
  if (user.role !== 'driver' || !user.driverId) {
    throw new AppError(403, 'FORBIDDEN', 'Only authenticated drivers can submit locations');
  }

  const driverRes = await pool.query<DriverLookupRow>(
    `SELECT id, driver_code
     FROM drivers
     WHERE driver_code = $1
     LIMIT 1`,
    [input.driverId]
  );

  const driverRow = driverRes.rows[0];
  if (!driverRow || driverRow.id !== user.driverId) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'driverId does not match the authenticated driver'
    );
  }

  const bookingRes = await pool.query<BookingLookupRow>(
    `SELECT id, booking_code, driver_id, status
     FROM bookings
     WHERE booking_code = $1
     LIMIT 1`,
    [input.bookingId]
  );

  const bookingRow = bookingRes.rows[0];
  if (!bookingRow) {
    throw new AppError(404, 'NOT_FOUND', `Booking '${input.bookingId}' not found`);
  }

  if (bookingRow.driver_id !== driverRow.id) {
    throw new AppError(403, 'FORBIDDEN', 'Booking is not assigned to this driver');
  }

  if (bookingRow.status !== 'assigned' && bookingRow.status !== 'active') {
    throw new AppError(
      409,
      'BOOKING_NOT_ACTIVE',
      `Booking '${bookingRow.booking_code}' is '${bookingRow.status}' and not accepting updates`
    );
  }

  const accuracy = input.accuracy ?? null;
  const heading = input.heading ?? null;
  const speed = input.speed ?? null;
  const recordedAtIso = new Date(input.recordedAt).toISOString();

  const txResult = await withTransaction(async (client) => {
    const historyRes = await client.query<{ id: string }>(
      `INSERT INTO driver_locations
         (driver_id, booking_id, latitude, longitude, accuracy, heading, speed, recorded_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (driver_id, recorded_at) DO NOTHING
       RETURNING id`,
      [
        driverRow.id,
        bookingRow.id,
        input.latitude,
        input.longitude,
        accuracy,
        heading,
        speed,
        recordedAtIso,
      ]
    );

    const latestRes = await client.query<{ driver_id: string }>(
      `INSERT INTO latest_driver_locations
         (driver_id, booking_id, latitude, longitude, accuracy, heading, speed, recorded_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (driver_id) DO UPDATE SET
         booking_id  = EXCLUDED.booking_id,
         latitude    = EXCLUDED.latitude,
         longitude   = EXCLUDED.longitude,
         accuracy    = EXCLUDED.accuracy,
         heading     = EXCLUDED.heading,
         speed       = EXCLUDED.speed,
         recorded_at = EXCLUDED.recorded_at,
         updated_at  = now()
       WHERE EXCLUDED.recorded_at > latest_driver_locations.recorded_at
       RETURNING driver_id`,
      [
        driverRow.id,
        bookingRow.id,
        input.latitude,
        input.longitude,
        accuracy,
        heading,
        speed,
        recordedAtIso,
      ]
    );

    return {
      insertedRow: historyRes.rows[0] ?? null,
      appliedToLatest: latestRes.rows.length > 0,
    };
  });

  if (!txResult.insertedRow) {
    return {
      statusCode: 200,
      body: {
        accepted: false,
        reason: 'duplicate',
      },
    };
  }

  if (txResult.appliedToLatest) {
    emitDriverLocation({
      driverId: driverRow.id,
      driverCode: driverRow.driver_code,
      bookingId: bookingRow.id,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracy,
      heading,
      speed,
      recordedAt: recordedAtIso,
    });
  }

  return {
    statusCode: 201,
    body: {
      accepted: true,
      appliedToLatest: txResult.appliedToLatest,
      id: Number(txResult.insertedRow.id),
      recordedAt: recordedAtIso,
    },
  };
}
