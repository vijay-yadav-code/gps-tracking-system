// Load test simulating 1,000 active drivers sending updates every 5 seconds (200 req/s).
// Provisions 120 dedicated test drivers with active bookings and pre-signed JWTs,
// runs autocannon across 60 connections for 30s at overallRate=200 with unique monotonic
// recordedAt timestamps per driver, logs metrics, and cleans up test rows.
//
// Usage: node scripts/load-test.js (requires Postgres + backend running on PORT 4000)

require('dotenv/config');
const autocannon = require('autocannon');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const API_URL = process.env.API_URL || 'http://localhost:4000';
const DRIVER_COUNT = 120;
const CONNECTIONS = 60;
const DURATION_SECONDS = 30;
const OVERALL_RATE = 200;

async function provisionLoadTestDrivers(pool) {
  const passwordHash = await bcrypt.hash('password123', 10);
  const drivers = [];

  for (let i = 1; i <= DRIVER_COUNT; i += 1) {
    const suffix = String(i).padStart(3, '0');
    const email = `loadtest-driver-${suffix}@test.com`;
    const driverCode = `LT-DRIVER-${suffix}`;
    const bookingCode = `LT-BOOKING-${suffix}`;

    const userRes = await pool.query(
      `INSERT INTO users (email, password_hash, role, name)
       VALUES ($1, $2, 'driver', $3)
       RETURNING id`,
      [email, passwordHash, `Load Driver ${suffix}`]
    );
    const userId = userRes.rows[0].id;

    const driverRes = await pool.query(
      `INSERT INTO drivers (user_id, driver_code, status)
       VALUES ($1, $2, 'on_trip')
       RETURNING id`,
      [userId, driverCode]
    );
    const driverId = driverRes.rows[0].id;

    await pool.query(
      `INSERT INTO bookings (booking_code, driver_id, status, started_at)
       VALUES ($1, $2, 'active', now())`,
      [bookingCode, driverId]
    );

    const token = jwt.sign(
      {
        sub: userId,
        role: 'driver',
        name: `Load Driver ${suffix}`,
        driverId,
        driverCode,
      },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    drivers.push({
      userId,
      driverId,
      driverCode,
      bookingCode,
      token,
    });
  }

  return drivers;
}

async function cleanupLoadTestDrivers(pool) {
  await pool.query(`
    DELETE FROM latest_driver_locations
    WHERE driver_id IN (SELECT id FROM drivers WHERE driver_code LIKE 'LT-DRIVER-%')
  `);
  await pool.query(`
    DELETE FROM driver_locations
    WHERE driver_id IN (SELECT id FROM drivers WHERE driver_code LIKE 'LT-DRIVER-%')
  `);
  await pool.query(`DELETE FROM bookings WHERE booking_code LIKE 'LT-BOOKING-%'`);
  await pool.query(`DELETE FROM users WHERE email LIKE 'loadtest-driver-%@test.com'`);
}

function runAutocannon(drivers) {
  return new Promise((resolve, reject) => {
    const baseMs = Date.now() - 120_000;
    let nextClientIndex = 0;

    const instance = autocannon(
      {
        url: `${API_URL}/api/v1/drivers/location`,
        connections: CONNECTIONS,
        duration: DURATION_SECONDS,
        overallRate: OVERALL_RATE,
        setupClient: (client) => {
          const clientIdx = nextClientIndex++;
          const ownedDrivers = [
            drivers[clientIdx % drivers.length],
            drivers[(clientIdx + CONNECTIONS) % drivers.length],
          ];
          let seq = 0;

          client.setRequests([
            {
              method: 'POST',
              path: '/api/v1/drivers/location',
              setupRequest: (req) => {
                const drv = ownedDrivers[seq % ownedDrivers.length];
                const step = Math.floor(seq / ownedDrivers.length);
                seq += 1;

                const recordedAt = new Date(baseMs + step * 10 + (clientIdx % 10)).toISOString();
                const payload = JSON.stringify({
                  driverId: drv.driverCode,
                  bookingId: drv.bookingCode,
                  latitude: 51.5074 + (step % 50) * 0.0001,
                  longitude: -0.1278 + (clientIdx % 20) * 0.0001,
                  accuracy: 6,
                  heading: (step * 15) % 360,
                  speed: 12.5,
                  recordedAt,
                });

                return {
                  ...req,
                  headers: {
                    ...req.headers,
                    'content-type': 'application/json',
                    authorization: `Bearer ${drv.token}`,
                  },
                  body: payload,
                };
              },
            },
          ]);
        },
      },
      (err, result) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(result);
      }
    );

    autocannon.track(instance, { renderProgressBar: false });
  });
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await cleanupLoadTestDrivers(pool);
    const drivers = await provisionLoadTestDrivers(pool);
    process.stdout.write(
      `Provisioned ${drivers.length} load-test drivers. Starting ${DURATION_SECONDS}s load test at ${OVERALL_RATE} req/s...\n`
    );

    const result = await runAutocannon(drivers);
    process.stdout.write('\n' + autocannon.printResult(result) + '\n');
    process.stdout.write(
      `Summary: 2xx=${result['2xx']} non2xx=${result.non2xx} errors=${result.errors} timeouts=${result.timeouts} req/s=${result.requests.average} p99=${result.latency.p99}ms\n`
    );
  } finally {
    await cleanupLoadTestDrivers(pool);
    await pool.end();
  }
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
