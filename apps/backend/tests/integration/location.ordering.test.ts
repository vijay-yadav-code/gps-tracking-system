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

describe('Location ordering, deduplication, and history queries', () => {
  let fixtures: TestFixtures;
  let driverToken: string;
  let dispatcherToken: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await seedTestFixtures();
    driverToken = await loginAs(fixtures.driver1Email, fixtures.password);
    dispatcherToken = await loginAs(fixtures.dispatcherEmail, fixtures.password);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('keeps latest at t=10 when out-of-order t=5 arrives, and ignores duplicate t=10', async () => {
    const baseMs = Date.now() - 60_000;
    const t10 = new Date(baseMs + 10_000).toISOString();
    const t5 = new Date(baseMs + 5_000).toISOString();

    const firstRes = await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        driverId: 'DRIVER-001',
        bookingId: 'BOOKING-001',
        latitude: 51.51,
        longitude: -0.12,
        accuracy: 5,
        heading: 90,
        speed: 10,
        recordedAt: t10,
      })
      .expect(201);

    expect(firstRes.body).toMatchObject({
      accepted: true,
      appliedToLatest: true,
    });

    const olderRes = await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        driverId: 'DRIVER-001',
        bookingId: 'BOOKING-001',
        latitude: 51.5,
        longitude: -0.13,
        accuracy: 5,
        heading: 45,
        speed: 8,
        recordedAt: t5,
      })
      .expect(201);

    expect(olderRes.body).toMatchObject({
      accepted: true,
      appliedToLatest: false,
    });

    const latestRes = await request(app)
      .get('/api/v1/drivers/DRIVER-001/location')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .expect(200);

    expect(latestRes.body.latitude).toBe(51.51);
    expect(latestRes.body.recordedAt).toBe(t10);

    const dupRes = await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        driverId: 'DRIVER-001',
        bookingId: 'BOOKING-001',
        latitude: 51.51,
        longitude: -0.12,
        accuracy: 5,
        heading: 90,
        speed: 10,
        recordedAt: t10,
      })
      .expect(200);

    expect(dupRes.body).toEqual({
      accepted: false,
      reason: 'duplicate',
    });

    const countRes = await pool.query<{ count: string }>(
      `SELECT count(*) AS count FROM driver_locations WHERE driver_id = $1`,
      [fixtures.driver1Id]
    );
    expect(Number(countRes.rows[0].count)).toBe(2);
  });

  it('returns the latest N points ordered chronologically (ASC) when limit is set', async () => {
    const baseMs = Date.now() - 120_000;
    const timestamps = [1, 2, 3, 4, 5].map((i) =>
      new Date(baseMs + i * 5_000).toISOString()
    );

    for (let i = 0; i < timestamps.length; i += 1) {
      await request(app)
        .post('/api/v1/drivers/location')
        .set('Authorization', `Bearer ${driverToken}`)
        .send({
          driverId: 'DRIVER-001',
          bookingId: 'BOOKING-001',
          latitude: 51.5 + i * 0.001,
          longitude: -0.12,
          accuracy: 5,
          heading: null,
          speed: null,
          recordedAt: timestamps[i],
        })
        .expect(201);
    }

    const histRes = await request(app)
      .get('/api/v1/drivers/DRIVER-001/location-history?bookingId=BOOKING-001&limit=3')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .expect(200);

    expect(histRes.body.points).toHaveLength(3);
    expect(histRes.body.points.map((p: { recordedAt: string }) => p.recordedAt)).toEqual(
      timestamps.slice(2)
    );
  });
});
