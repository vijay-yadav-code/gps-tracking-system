import { pool, withTransaction } from '../../db/pool';
import {
  emitDriverLocation,
  emitDriverStatus,
  type BookingStatus,
  type DriverStatus,
} from '../../realtime/events';
import type { AuthUser } from '../../types/express';
import { AppError } from '../../utils/AppError';
import { isUuid } from '../../utils/uuid';
import type {
  IngestLocationInput,
  LocationHistoryQuery,
} from './location.schema';

interface DriverLookupRow {
  id: string;
  driver_code: string;
  status: DriverStatus;
}

interface BookingLookupRow {
  id: string;
  booking_code: string;
  driver_id: string | null;
  status: BookingStatus;
  started_at: Date | string | null;
}

interface LatestLocationRow {
  driver_id: string;
  driver_code: string;
  booking_id: string | null;
  booking_code: string | null;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  recorded_at: Date | string;
}

interface HistoryPointRow {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  recorded_at: Date | string;
}

interface LiveDriverRow {
  driver_id: string;
  driver_code: string;
  name: string;
  status: DriverStatus;
  booking_id: string | null;
  booking_code: string | null;
  booking_status: BookingStatus | null;
  started_at: Date | string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  recorded_at: Date | string | null;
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

async function resolveDriverAndAuthorize(
  driverIdOrCode: string,
  user: AuthUser
): Promise<DriverLookupRow> {
  const query = isUuid(driverIdOrCode)
    ? `SELECT id, driver_code FROM drivers WHERE id = $1::uuid LIMIT 1`
    : `SELECT id, driver_code FROM drivers WHERE driver_code = $1 LIMIT 1`;

  const res = await pool.query<DriverLookupRow>(query, [driverIdOrCode]);
  const driver = res.rows[0];
  if (!driver) {
    throw new AppError(404, 'NOT_FOUND', `Driver '${driverIdOrCode}' not found`);
  }

  if (user.role === 'driver' && user.driverId !== driver.id) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Drivers can only view their own location data'
    );
  }

  return driver;
}

export async function ingestLocation(
  input: IngestLocationInput,
  user: AuthUser
): Promise<IngestLocationResult> {
  if (user.role !== 'driver' || !user.driverId) {
    throw new AppError(403, 'FORBIDDEN', 'Only authenticated drivers can submit locations');
  }

  const driverRes = await pool.query<DriverLookupRow>(
    `SELECT id, driver_code, status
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
    `SELECT id, booking_code, driver_id, status, started_at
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

    let restoredStatus: DriverStatus | null = null;
    if (historyRes.rows.length > 0 && driverRow.status === 'offline') {
      const targetStatus: DriverStatus =
        bookingRow.status === 'active' ? 'on_trip' : 'available';
      const statusRes = await client.query<{ status: DriverStatus }>(
        `UPDATE drivers
         SET status = $2, updated_at = now()
         WHERE id = $1 AND status = 'offline'
         RETURNING status`,
        [driverRow.id, targetStatus]
      );
      restoredStatus = statusRes.rows[0]?.status ?? null;
    }

    return {
      insertedRow: historyRes.rows[0] ?? null,
      appliedToLatest: latestRes.rows.length > 0,
      restoredStatus,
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

  if (txResult.restoredStatus) {
    emitDriverStatus({
      driverId: driverRow.id,
      driverCode: driverRow.driver_code,
      status: txResult.restoredStatus,
      bookingId: bookingRow.id,
      bookingCode: bookingRow.booking_code,
      bookingStatus: bookingRow.status,
      startedAt: bookingRow.started_at
        ? new Date(bookingRow.started_at).toISOString()
        : null,
    });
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

export async function getDriverLatestLocation(
  driverIdOrCode: string,
  user: AuthUser
) {
  const driver = await resolveDriverAndAuthorize(driverIdOrCode, user);

  const res = await pool.query<LatestLocationRow>(
    `SELECT
       d.id AS driver_id,
       d.driver_code,
       l.booking_id,
       b.booking_code,
       l.latitude,
       l.longitude,
       l.accuracy,
       l.heading,
       l.speed,
       l.recorded_at
     FROM latest_driver_locations l
     INNER JOIN drivers d ON d.id = l.driver_id
     LEFT JOIN bookings b ON b.id = l.booking_id
     WHERE l.driver_id = $1
     LIMIT 1`,
    [driver.id]
  );

  const row = res.rows[0];
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'No recorded location found for driver');
  }

  return {
    driverId: row.driver_id,
    driverCode: row.driver_code,
    bookingId: row.booking_id,
    bookingCode: row.booking_code,
    latitude: row.latitude,
    longitude: row.longitude,
    accuracy: row.accuracy,
    heading: row.heading,
    speed: row.speed,
    recordedAt: new Date(row.recorded_at).toISOString(),
  };
}

export async function getDriverLocationHistory(
  driverIdOrCode: string,
  query: LocationHistoryQuery,
  user: AuthUser
) {
  const driver = await resolveDriverAndAuthorize(driverIdOrCode, user);

  let resolvedBookingId: string | null = null;
  if (query.bookingId) {
    const bookingQuery = isUuid(query.bookingId)
      ? `SELECT id FROM bookings WHERE id = $1::uuid LIMIT 1`
      : `SELECT id FROM bookings WHERE booking_code = $1 LIMIT 1`;

    const bookingRes = await pool.query<{ id: string }>(bookingQuery, [query.bookingId]);
    const booking = bookingRes.rows[0];
    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', `Booking '${query.bookingId}' not found`);
    }
    resolvedBookingId = booking.id;
  }

  const pointsRes = resolvedBookingId
    ? await pool.query<HistoryPointRow>(
        `SELECT latitude, longitude, accuracy, heading, speed, recorded_at
         FROM (
           SELECT latitude, longitude, accuracy, heading, speed, recorded_at
           FROM driver_locations
           WHERE driver_id = $1 AND booking_id = $2
           ORDER BY recorded_at DESC
           LIMIT $3
         ) recent
         ORDER BY recorded_at ASC`,
        [driver.id, resolvedBookingId, query.limit]
      )
    : await pool.query<HistoryPointRow>(
        `SELECT latitude, longitude, accuracy, heading, speed, recorded_at
         FROM (
           SELECT latitude, longitude, accuracy, heading, speed, recorded_at
           FROM driver_locations
           WHERE driver_id = $1
           ORDER BY recorded_at DESC
           LIMIT $2
         ) recent
         ORDER BY recorded_at ASC`,
        [driver.id, query.limit]
      );

  return {
    driverId: driver.id,
    bookingId: resolvedBookingId,
    points: pointsRes.rows.map((p) => ({
      latitude: p.latitude,
      longitude: p.longitude,
      accuracy: p.accuracy,
      heading: p.heading,
      speed: p.speed,
      recordedAt: new Date(p.recorded_at).toISOString(),
    })),
  };
}

export async function getLiveDrivers() {
  const res = await pool.query<LiveDriverRow>(
    `SELECT
       d.id AS driver_id,
       d.driver_code,
       u.name,
       d.status,
       cb.id AS booking_id,
       cb.booking_code,
       cb.status AS booking_status,
       cb.started_at,
       l.latitude,
       l.longitude,
       l.accuracy,
       l.heading,
       l.speed,
       l.recorded_at
     FROM drivers d
     INNER JOIN users u ON u.id = d.user_id
     LEFT JOIN latest_driver_locations l ON l.driver_id = d.id
     LEFT JOIN LATERAL (
       SELECT b.id, b.booking_code, b.status, b.started_at
       FROM bookings b
       WHERE b.driver_id = d.id
         AND b.status IN ('active', 'assigned')
       ORDER BY (b.status = 'active') DESC, b.created_at ASC
       LIMIT 1
     ) cb ON true
     ORDER BY d.driver_code ASC`
  );

  return {
    drivers: res.rows.map((row) => ({
      driverId: row.driver_id,
      driverCode: row.driver_code,
      name: row.name,
      status: row.status,
      bookingId: row.booking_id,
      bookingCode: row.booking_code,
      bookingStatus: row.booking_status,
      startedAt: row.started_at ? new Date(row.started_at).toISOString() : null,
      latitude: row.latitude,
      longitude: row.longitude,
      accuracy: row.accuracy,
      heading: row.heading,
      speed: row.speed,
      recordedAt: row.recorded_at ? new Date(row.recorded_at).toISOString() : null,
    })),
  };
}
