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

describe('POST /api/v1/drivers/location authorization & booking checks', () => {
  let fixtures: TestFixtures;
  let driver1Token: string;
  let driver2Token: string;
  let dispatcherToken: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await seedTestFixtures();
    driver1Token = await loginAs(fixtures.driver1Email, fixtures.password);
    driver2Token = await loginAs(fixtures.driver2Email, fixtures.password);
    dispatcherToken = await loginAs(fixtures.dispatcherEmail, fixtures.password);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  const payload = (driverId: string, bookingId: string) => ({
    driverId,
    bookingId,
    latitude: 51.5074,
    longitude: -0.1278,
    accuracy: 8,
    heading: 180,
    speed: 12.5,
    recordedAt: new Date().toISOString(),
  });

  it('rejects driver A posting driver B driverCode with 403', async () => {
    const res = await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send(payload('DRIVER-002', 'BOOKING-002'))
      .expect(403);

    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects dispatcher posting location with 403', async () => {
    const res = await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send(payload('DRIVER-001', 'BOOKING-001'))
      .expect(403);

    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects posting to a booking owned by another driver with 403', async () => {
    const res = await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driver2Token}`)
      .send(payload('DRIVER-002', 'BOOKING-001'))
      .expect(403);

    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects completed booking with 409 BOOKING_NOT_ACTIVE', async () => {
    const res = await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send(payload('DRIVER-001', 'BOOKING-000'))
      .expect(409);

    expect(res.body.error.code).toBe('BOOKING_NOT_ACTIVE');
  });

  it('rejects pending booking assigned/unassigned checks properly', async () => {
    const res = await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send(payload('DRIVER-001', 'BOOKING-003'))
      .expect(403);

    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects missing booking with 404 NOT_FOUND', async () => {
    const res = await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send(payload('DRIVER-001', 'BOOKING-999'))
      .expect(404);

    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('restores an offline driver to on_trip when a valid location update arrives', async () => {
    await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${driver1Token}`)
      .expect(200);

    await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driver1Token}`)
      .send(payload('DRIVER-001', 'BOOKING-001'))
      .expect(201);

    const statusRes = await pool.query<{ status: string }>(
      'SELECT status FROM drivers WHERE id = $1',
      [fixtures.driver1Id]
    );
    expect(statusRes.rows[0].status).toBe('on_trip');
  });
});
