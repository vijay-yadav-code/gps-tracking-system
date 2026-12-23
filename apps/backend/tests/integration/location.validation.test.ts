import request from 'supertest';
import { app } from '../../src/app';
import {
  closeDatabase,
  loginAs,
  resetDatabase,
  seedTestFixtures,
  type TestFixtures,
} from '../helpers/testDb';

describe('POST /api/v1/drivers/location validation', () => {
  let fixtures: TestFixtures;
  let driverToken: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await seedTestFixtures();
    driverToken = await loginAs(fixtures.driver1Email, fixtures.password);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  const validBody = () => ({
    driverId: 'DRIVER-001',
    bookingId: 'BOOKING-001',
    latitude: 51.5074,
    longitude: -0.1278,
    accuracy: 8,
    heading: 180,
    speed: 12.5,
    recordedAt: new Date().toISOString(),
  });

  it('rejects missing latitude with 400 VALIDATION_ERROR', async () => {
    const { latitude: _lat, ...body } = validBody();
    const res = await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driverToken}`)
      .send(body)
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects latitude 999 and longitude -999 with 400', async () => {
    await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ ...validBody(), latitude: 999 })
      .expect(400);

    await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ ...validBody(), longitude: -999 })
      .expect(400);
  });

  it('rejects missing recordedAt with 400', async () => {
    const { recordedAt: _r, ...body } = validBody();
    await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driverToken}`)
      .send(body)
      .expect(400);
  });

  it('rejects future recordedAt (>5 min) and old recordedAt (>24h) with 400', async () => {
    const futureIso = new Date(Date.now() + 6 * 60 * 1000).toISOString();
    await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ ...validBody(), recordedAt: futureIso })
      .expect(400);

    const staleIso = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    await request(app)
      .post('/api/v1/drivers/location')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ ...validBody(), recordedAt: staleIso })
      .expect(400);
  });
});
