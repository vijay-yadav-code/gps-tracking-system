import 'dotenv/config';
import bcrypt from 'bcrypt';
import { pool, withTransaction } from '../src/db/pool';
import { logger } from '../src/utils/logger';

interface SeedPoint {
  lat: number;
  lng: number;
  heading: number;
  speed: number;
  minutesAgo: number;
}

// Route through central London for completed BOOKING-000 history demo
const BOOKING_000_ROUTE: SeedPoint[] = [
  { lat: 51.5007, lng: -0.1246, heading: 15, speed: 8.5, minutesAgo: 20 },
  { lat: 51.5034, lng: -0.1260, heading: 350, speed: 10.2, minutesAgo: 18 },
  { lat: 51.5065, lng: -0.1272, heading: 20, speed: 11.4, minutesAgo: 16 },
  { lat: 51.5081, lng: -0.1281, heading: 45, speed: 9.8, minutesAgo: 14 },
  { lat: 51.5105, lng: -0.1248, heading: 55, speed: 12.1, minutesAgo: 12 },
  { lat: 51.5129, lng: -0.1205, heading: 35, speed: 13.0, minutesAgo: 10 },
  { lat: 51.5156, lng: -0.1180, heading: 25, speed: 11.7, minutesAgo: 8 },
  { lat: 51.5182, lng: -0.1165, heading: 10, speed: 7.4, minutesAgo: 6 },
];

async function seed() {
  const passwordHash = await bcrypt.hash('password123', 10);

  await withTransaction(async (client) => {
    await client.query(`
      TRUNCATE TABLE
        latest_driver_locations,
        driver_locations,
        bookings,
        drivers,
        users
      RESTART IDENTITY CASCADE
    `);

    await client.query(
      `INSERT INTO users (email, password_hash, role, name)
       VALUES ($1, $2, 'dispatcher', $3)`,
      ['dispatcher@test.com', passwordHash, 'Dispatch Admin']
    );

    const driverUsers = [
      {
        email: 'driver1@test.com',
        name: 'Driver One',
        code: 'DRIVER-001',
        status: 'on_trip',
      },
      {
        email: 'driver2@test.com',
        name: 'Driver Two',
        code: 'DRIVER-002',
        status: 'available',
      },
      {
        email: 'driver3@test.com',
        name: 'Driver Three',
        code: 'DRIVER-003',
        status: 'offline',
      },
    ] as const;

    const driverIds = new Map<string, string>();

    for (const d of driverUsers) {
      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, role, name)
         VALUES ($1, $2, 'driver', $3)
         RETURNING id`,
        [d.email, passwordHash, d.name]
      );
      const userId = userRes.rows[0].id;

      const driverRes = await client.query<{ id: string }>(
        `INSERT INTO drivers (user_id, driver_code, status)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [userId, d.code, d.status]
      );
      driverIds.set(d.code, driverRes.rows[0].id);
    }

    const driver1Id = driverIds.get('DRIVER-001')!;
    const driver2Id = driverIds.get('DRIVER-002')!;

    const booking0Res = await client.query<{ id: string }>(
      `INSERT INTO bookings (booking_code, driver_id, status, started_at, completed_at)
       VALUES ('BOOKING-000', $1, 'completed', now() - interval '20 minutes', now() - interval '6 minutes')
       RETURNING id`,
      [driver1Id]
    );
    const booking0Id = booking0Res.rows[0].id;

    for (const pt of BOOKING_000_ROUTE) {
      await client.query(
        `INSERT INTO driver_locations
           (driver_id, booking_id, latitude, longitude, accuracy, heading, speed, recorded_at)
         VALUES ($1, $2, $3, $4, 6, $5, $6, now() - ($7 * interval '1 minute'))`,
        [driver1Id, booking0Id, pt.lat, pt.lng, pt.heading, pt.speed, pt.minutesAgo]
      );
    }

    const booking1Res = await client.query<{ id: string }>(
      `INSERT INTO bookings (booking_code, driver_id, status, started_at)
       VALUES ('BOOKING-001', $1, 'active', now())
       RETURNING id`,
      [driver1Id]
    );
    const booking1Id = booking1Res.rows[0].id;

    await client.query(
      `INSERT INTO bookings (booking_code, driver_id, status)
       VALUES ('BOOKING-002', $1, 'assigned')`,
      [driver2Id]
    );

    await client.query(
      `INSERT INTO bookings (booking_code, driver_id, status)
       VALUES ('BOOKING-003', NULL, 'pending')`
    );

    const initialLat = 51.5074;
    const initialLng = -0.1278;

    await client.query(
      `INSERT INTO driver_locations
         (driver_id, booking_id, latitude, longitude, accuracy, heading, speed, recorded_at)
       VALUES ($1, $2, $3, $4, 8, 180, 12.5, now() - interval '5 seconds')`,
      [driver1Id, booking1Id, initialLat, initialLng]
    );

    await client.query(
      `INSERT INTO latest_driver_locations
         (driver_id, booking_id, latitude, longitude, accuracy, heading, speed, recorded_at)
       VALUES ($1, $2, $3, $4, 8, 180, 12.5, now() - interval '5 seconds')`,
      [driver1Id, booking1Id, initialLat, initialLng]
    );
  });

  logger.info('Database seeded successfully');
}

seed()
  .catch((err) => {
    logger.error({ err }, 'Database seed failed');
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
