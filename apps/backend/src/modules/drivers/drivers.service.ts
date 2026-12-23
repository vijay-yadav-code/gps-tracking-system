import { pool } from '../../db/pool';
import type { BookingStatus } from '../../realtime/events';

interface ActiveBookingRow {
  id: string;
  booking_code: string;
  status: BookingStatus;
  started_at: Date | string | null;
}

export async function getActiveBookingForDriver(driverId: string) {
  const result = await pool.query<ActiveBookingRow>(
    `SELECT id, booking_code, status, started_at
     FROM bookings
     WHERE driver_id = $1 AND status IN ('active', 'assigned')
     ORDER BY (status = 'active') DESC, created_at ASC
     LIMIT 1`,
    [driverId]
  );

  const row = result.rows[0];
  if (!row) {
    return { booking: null };
  }

  return {
    booking: {
      id: row.id,
      bookingCode: row.booking_code,
      status: row.status,
      startedAt: row.started_at ? new Date(row.started_at).toISOString() : null,
    },
  };
}
