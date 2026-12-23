import bcrypt from 'bcrypt';
import request from 'supertest';
import { app } from '../../src/app';
import { pool } from '../../src/db/pool';

export function assertTestDatabase(): void {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_URL must be set for integration tests');
  }
  const dbName = new URL(dbUrl).pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to run integration tests against non-test database: "${dbName}"`
    );
  }
}

export async function resetDatabase(): Promise<void> {
  assertTestDatabase();
  await pool.query(`
    TRUNCATE TABLE
      latest_driver_locations,
      driver_locations,
      bookings,
      drivers,
      users
    RESTART IDENTITY CASCADE
  `);
}

export async function closeDatabase(): Promise<void> {
  await pool.end();
}

export interface TestFixtures {
  dispatcherEmail: string;
  driver1Email: string;
  driver2Email: string;
  driver3Email: string;
  driver1Id: string;
  driver2Id: string;
  driver3Id: string;
  bookingActiveId: string;
  bookingAssignedId: string;
  bookingCompletedId: string;
  bookingPendingId: string;
  password: string;
}

export async function seedTestFixtures(): Promise<TestFixtures> {
  assertTestDatabase();
  const password = 'password123';
  const passwordHash = await bcrypt.hash(password, 10);

  await pool.query(
    `INSERT INTO users (email, password_hash, role, name)
     VALUES ('dispatcher@test.com', $1, 'dispatcher', 'Dispatch Admin')`,
    [passwordHash]
  );

  const insertDriver = async (
    email: string,
    name: string,
    code: string,
    status: 'offline' | 'available' | 'on_trip'
  ): Promise<string> => {
    const u = await pool.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role, name)
       VALUES ($1, $2, 'driver', $3)
       RETURNING id`,
      [email, passwordHash, name]
    );
    const d = await pool.query<{ id: string }>(
      `INSERT INTO drivers (user_id, driver_code, status)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [u.rows[0].id, code, status]
    );
    return d.rows[0].id;
  };

  const driver1Id = await insertDriver('driver1@test.com', 'Driver One', 'DRIVER-001', 'on_trip');
  const driver2Id = await insertDriver('driver2@test.com', 'Driver Two', 'DRIVER-002', 'available');
  const driver3Id = await insertDriver('driver3@test.com', 'Driver Three', 'DRIVER-003', 'offline');

  const bCompleted = await pool.query<{ id: string }>(
    `INSERT INTO bookings (booking_code, driver_id, status, started_at, completed_at)
     VALUES ('BOOKING-000', $1, 'completed', now() - interval '20 minutes', now() - interval '5 minutes')
     RETURNING id`,
    [driver1Id]
  );

  const bActive = await pool.query<{ id: string }>(
    `INSERT INTO bookings (booking_code, driver_id, status, started_at)
     VALUES ('BOOKING-001', $1, 'active', now())
     RETURNING id`,
    [driver1Id]
  );

  const bAssigned = await pool.query<{ id: string }>(
    `INSERT INTO bookings (booking_code, driver_id, status)
     VALUES ('BOOKING-002', $1, 'assigned')
     RETURNING id`,
    [driver2Id]
  );

  const bPending = await pool.query<{ id: string }>(
    `INSERT INTO bookings (booking_code, driver_id, status)
     VALUES ('BOOKING-003', NULL, 'pending')
     RETURNING id`
  );

  return {
    dispatcherEmail: 'dispatcher@test.com',
    driver1Email: 'driver1@test.com',
    driver2Email: 'driver2@test.com',
    driver3Email: 'driver3@test.com',
    driver1Id,
    driver2Id,
    driver3Id,
    bookingActiveId: bActive.rows[0].id,
    bookingAssignedId: bAssigned.rows[0].id,
    bookingCompletedId: bCompleted.rows[0].id,
    bookingPendingId: bPending.rows[0].id,
    password,
  };
}

export async function loginAs(email: string, password = 'password123'): Promise<string> {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password })
    .expect(200);
  return res.body.token as string;
}
