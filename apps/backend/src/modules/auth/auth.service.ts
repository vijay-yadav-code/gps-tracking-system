import bcrypt from 'bcrypt';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env';
import { pool } from '../../db/pool';
import {
  emitDriverStatus,
  type BookingStatus,
  type DriverStatus,
} from '../../realtime/events';
import type { AuthUser } from '../../types/express';
import { AppError } from '../../utils/AppError';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: 'driver' | 'dispatcher';
  name: string;
  driver_id: string | null;
  driver_code: string | null;
  driver_status: DriverStatus | null;
}

interface DriverBookingRow {
  id: string;
  booking_code: string;
  status: BookingStatus;
  started_at: Date | string | null;
}

async function getCurrentDriverBooking(driverId: string): Promise<DriverBookingRow | null> {
  const result = await pool.query<DriverBookingRow>(
    `SELECT id, booking_code, status, started_at
     FROM bookings
     WHERE driver_id = $1 AND status IN ('active', 'assigned')
     ORDER BY (status = 'active') DESC, created_at ASC
     LIMIT 1`,
    [driverId]
  );
  return result.rows[0] ?? null;
}

function formatUserResponse(row: Pick<UserRow, 'id' | 'role' | 'name' | 'driver_id' | 'driver_code'>): AuthUser {
  return {
    id: row.id,
    role: row.role,
    name: row.name,
    ...(row.role === 'driver' && row.driver_id ? { driverId: row.driver_id } : {}),
    ...(row.role === 'driver' && row.driver_code ? { driverCode: row.driver_code } : {}),
  };
}

export async function login(email: string, password: string) {
  const userResult = await pool.query<UserRow>(
    `SELECT
       u.id,
       u.email,
       u.password_hash,
       u.role,
       u.name,
       d.id AS driver_id,
       d.driver_code,
       d.status AS driver_status
     FROM users u
     LEFT JOIN drivers d ON d.user_id = u.id
     WHERE LOWER(u.email) = LOWER($1)
     LIMIT 1`,
    [email.trim()]
  );

  const userRow = userResult.rows[0];
  if (!userRow) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
  }

  const passwordValid = await bcrypt.compare(password, userRow.password_hash);
  if (!passwordValid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
  }

  if (userRow.role === 'driver') {
    if (!userRow.driver_id || !userRow.driver_code) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Driver profile not found for user');
    }

    if (userRow.driver_status === 'offline') {
      const currentBooking = await getCurrentDriverBooking(userRow.driver_id);
      const nextStatus: DriverStatus =
        currentBooking?.status === 'active' ? 'on_trip' : 'available';

      await pool.query(
        `UPDATE drivers
         SET status = $2, updated_at = now()
         WHERE id = $1`,
        [userRow.driver_id, nextStatus]
      );

      emitDriverStatus({
        driverId: userRow.driver_id,
        driverCode: userRow.driver_code,
        status: nextStatus,
        bookingId: currentBooking?.id ?? null,
        bookingCode: currentBooking?.booking_code ?? null,
        bookingStatus: currentBooking?.status ?? null,
        startedAt: currentBooking?.started_at
          ? new Date(currentBooking.started_at).toISOString()
          : null,
      });
    }
  }

  const user = formatUserResponse(userRow);
  const payload = {
    sub: user.id,
    role: user.role,
    name: user.name,
    ...(user.driverId ? { driverId: user.driverId } : {}),
    ...(user.driverCode ? { driverCode: user.driverCode } : {}),
  };

  const token = jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  });

  return { token, user };
}

export async function logout(user: AuthUser) {
  if (user.role === 'driver' && user.driverId && user.driverCode) {
    await pool.query(
      `UPDATE drivers
       SET status = 'offline', updated_at = now()
       WHERE id = $1`,
      [user.driverId]
    );

    const currentBooking = await getCurrentDriverBooking(user.driverId);

    emitDriverStatus({
      driverId: user.driverId,
      driverCode: user.driverCode,
      status: 'offline',
      bookingId: currentBooking?.id ?? null,
      bookingCode: currentBooking?.booking_code ?? null,
      bookingStatus: currentBooking?.status ?? null,
      startedAt: currentBooking?.started_at
        ? new Date(currentBooking.started_at).toISOString()
        : null,
    });
  }

  return { ok: true };
}

export async function getMe(userId: string) {
  const result = await pool.query<
    Pick<UserRow, 'id' | 'role' | 'name' | 'driver_id' | 'driver_code'>
  >(
    `SELECT
       u.id,
       u.role,
       u.name,
       d.id AS driver_id,
       d.driver_code
     FROM users u
     LEFT JOIN drivers d ON d.user_id = u.id
     WHERE u.id = $1
     LIMIT 1`,
    [userId]
  );

  const row = result.rows[0];
  if (!row) {
    throw new AppError(401, 'UNAUTHORIZED', 'User not found');
  }

  return { user: formatUserResponse(row) };
}
