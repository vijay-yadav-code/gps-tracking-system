import request from 'supertest';
import { app } from '../../src/app';
import { pool } from '../../src/db/pool';
import {
  closeDatabase,
  loginAs,
  resetDatabase,
  seedTestFixtures,
  type TestFixtures,
} from '../helpers/testDb';

describe('Bookings lifecycle integration', () => {
  let fixtures: TestFixtures;
  let driver1Token: string;
  let driver2Token: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await seedTestFixtures();
    driver1Token = await loginAs(fixtures.driver1Email, fixtures.password);
    driver2Token = await loginAs(fixtures.driver2Email, fixtures.password);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('starts an assigned booking, sets driver on_trip, completes it, and blocks subsequent location updates', async () => {
    const startRes = await request(app)
      .post('/api/v1/bookings/BOOKING-002/start')
      .set('Authorization', `Bearer ${driver2Token}`)
      .expect(200);

    expect(startRes.body.booking.status).toBe('active');
    expect(startRes.body.booking.startedAt).toEqual(expect.any(String));

    const driverAfterStart = await pool.query<{ status: string }>(
      'SELECT status FROM drivers WHERE id = $1',
      [fixtures.driver2Id]
    );
    expect(driverAfterStart.rows[0].status).toBe('on_trip');

    const completeRes = await request(app)
      .post('/api/v1/bookings/BOOKING-002/complete')
      .set('Authorization', `Bearer ${driver2Token}`)
      .expect(200);

    expect(completeRes.body.booking.status).toBe('completed');
    expect(completeRes.body.booking.completedAt).toEqual(expect.any(String));

    const driverAfterComplete = await pool.query<{ status: string }>(
      'SELECT status FROM drivers WHERE id = $1',
      [fixtures.driver2Id]
    );
    expect(driverAfterComplete.rows[0].status).toBe('available');

    const locRes = await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driver2Token}`)
      .send({
        driverId: 'DRIVER-002',
        bookingId: 'BOOKING-002',
        latitude: 51.5074,
        longitude: -0.1278,
        accuracy: 8,
        heading: 180,
        speed: 12.5,
        recordedAt: new Date().toISOString(),
      })
      .expect(409);

    expect(locRes.body.error.code).toBe('BOOKING_NOT_ACTIVE');
  });

  it('rejects starting a second assigned booking while driver already has an active booking with 409 CONFLICT', async () => {
    await pool.query(
      `INSERT INTO bookings (booking_code, driver_id, status)
       VALUES ('BOOKING-004', $1, 'assigned')`,
      [fixtures.driver1Id]
    );

    const res = await request(app)
      .post('/api/v1/bookings/BOOKING-004/start')
      .set('Authorization', `Bearer ${driver1Token}`)
      .expect(409);

    expect(res.body.error.code).toBe('CONFLICT');
  });
});
