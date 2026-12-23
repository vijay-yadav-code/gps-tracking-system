import { pool, withTransaction } from '../../db/pool';
import { emitDriverStatus, type BookingStatus } from '../../realtime/events';
import type { AuthUser } from '../../types/express';
import { AppError } from '../../utils/AppError';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface BookingListRow {
  id: string;
  booking_code: string;
  driver_id: string | null;
  driver_code: string | null;
  driver_name: string | null;
  status: BookingStatus;
  started_at: Date | string | null;
  completed_at: Date | string | null;
  created_at: Date | string;
}

interface BookingRow {
  id: string;
  booking_code: string;
  driver_id: string | null;
  status: BookingStatus;
  started_at: Date | string | null;
  completed_at: Date | string | null;
  created_at: Date | string;
}

function toIsoOrNull(value: Date | string | null): string | null {
  return value ? new Date(value).toISOString() : null;
}

function isPgUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === '23505'
  );
}

export async function listBookings() {
  const result = await pool.query<BookingListRow>(
    `SELECT
       b.id,
       b.booking_code,
       b.driver_id,
       d.driver_code,
       u.name AS driver_name,
       b.status,
       b.started_at,
       b.completed_at,
       b.created_at
     FROM bookings b
     LEFT JOIN drivers d ON d.id = b.driver_id
     LEFT JOIN users u ON u.id = d.user_id
     ORDER BY b.created_at DESC`
  );

  return {
    bookings: result.rows.map((row) => ({
      id: row.id,
      bookingCode: row.booking_code,
      driverId: row.driver_id,
      driverCode: row.driver_code,
      driverName: row.driver_name,
      status: row.status,
      startedAt: toIsoOrNull(row.started_at),
      completedAt: toIsoOrNull(row.completed_at),
      createdAt: new Date(row.created_at).toISOString(),
    })),
  };
}

export async function startBooking(idOrCode: string, user: AuthUser) {
  if (!user.driverId || !user.driverCode) {
    throw new AppError(403, 'FORBIDDEN', 'Driver profile required');
  }

  const isUuid = UUID_REGEX.test(idOrCode);

  const updated = await withTransaction(async (client) => {
    const lockQuery = isUuid
      ? `SELECT id, booking_code, driver_id, status, started_at, completed_at, created_at
         FROM bookings WHERE id = $1::uuid FOR UPDATE`
      : `SELECT id, booking_code, driver_id, status, started_at, completed_at, created_at
         FROM bookings WHERE booking_code = $1 FOR UPDATE`;

    const existingRes = await client.query<BookingRow>(lockQuery, [idOrCode]);
    const booking = existingRes.rows[0];

    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found');
    }

    if (booking.driver_id !== user.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'Booking is not assigned to this driver');
    }

    if (booking.status !== 'assigned') {
      throw new AppError(
        409,
        'CONFLICT',
        `Booking cannot be started from status '${booking.status}'`
      );
    }

    let updatedBooking: BookingRow;
    try {
      const updateRes = await client.query<BookingRow>(
        `UPDATE bookings
         SET status = 'active', started_at = now()
         WHERE id = $1
         RETURNING id, booking_code, driver_id, status, started_at, completed_at, created_at`,
        [booking.id]
      );
      updatedBooking = updateRes.rows[0];
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new AppError(
          409,
          'CONFLICT',
          'Driver already has another active booking'
        );
      }
      throw err;
    }

    await client.query(
      `UPDATE drivers
       SET status = 'on_trip', updated_at = now()
       WHERE id = $1`,
      [user.driverId]
    );

    return updatedBooking;
  });

  emitDriverStatus({
    driverId: user.driverId,
    driverCode: user.driverCode,
    status: 'on_trip',
    bookingId: updated.id,
    bookingCode: updated.booking_code,
    bookingStatus: 'active',
    startedAt: toIsoOrNull(updated.started_at),
  });

  return {
    booking: {
      id: updated.id,
      bookingCode: updated.booking_code,
      driverId: updated.driver_id,
      status: updated.status,
      startedAt: toIsoOrNull(updated.started_at),
      completedAt: toIsoOrNull(updated.completed_at),
      createdAt: new Date(updated.created_at).toISOString(),
    },
  };
}

export async function completeBooking(idOrCode: string, user: AuthUser) {
  if (!user.driverId || !user.driverCode) {
    throw new AppError(403, 'FORBIDDEN', 'Driver profile required');
  }

  const isUuid = UUID_REGEX.test(idOrCode);

  const { updated, nextAssigned } = await withTransaction(async (client) => {
    const lockQuery = isUuid
      ? `SELECT id, booking_code, driver_id, status, started_at, completed_at, created_at
         FROM bookings WHERE id = $1::uuid FOR UPDATE`
      : `SELECT id, booking_code, driver_id, status, started_at, completed_at, created_at
         FROM bookings WHERE booking_code = $1 FOR UPDATE`;

    const existingRes = await client.query<BookingRow>(lockQuery, [idOrCode]);
    const booking = existingRes.rows[0];

    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found');
    }

    if (booking.driver_id !== user.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'Booking is not assigned to this driver');
    }

    if (booking.status !== 'active') {
      throw new AppError(
        409,
        'CONFLICT',
        `Booking cannot be completed from status '${booking.status}'`
      );
    }

    const updateRes = await client.query<BookingRow>(
      `UPDATE bookings
       SET status = 'completed', completed_at = now()
       WHERE id = $1
       RETURNING id, booking_code, driver_id, status, started_at, completed_at, created_at`,
      [booking.id]
    );
    const updatedBooking = updateRes.rows[0];

    await client.query(
      `UPDATE drivers
       SET status = 'available', updated_at = now()
       WHERE id = $1`,
      [user.driverId]
    );

    const nextAssignedRes = await client.query<
      Pick<BookingRow, 'id' | 'booking_code' | 'status' | 'started_at'>
    >(
      `SELECT id, booking_code, status, started_at
       FROM bookings
       WHERE driver_id = $1 AND status = 'assigned'
       ORDER BY created_at ASC
       LIMIT 1`,
      [user.driverId]
    );

    return {
      updated: updatedBooking,
      nextAssigned: nextAssignedRes.rows[0] ?? null,
    };
  });

  emitDriverStatus({
    driverId: user.driverId,
    driverCode: user.driverCode,
    status: 'available',
    bookingId: nextAssigned?.id ?? null,
    bookingCode: nextAssigned?.booking_code ?? null,
    bookingStatus: nextAssigned?.status ?? null,
    startedAt: toIsoOrNull(nextAssigned?.started_at ?? null),
  });

  return {
    booking: {
      id: updated.id,
      bookingCode: updated.booking_code,
      driverId: updated.driver_id,
      status: updated.status,
      startedAt: toIsoOrNull(updated.started_at),
      completedAt: toIsoOrNull(updated.completed_at),
      createdAt: new Date(updated.created_at).toISOString(),
    },
  };
}
