import request from 'supertest';
import { app } from '../../src/app';
import {
  closeDatabase,
  loginAs,
  resetDatabase,
  seedTestFixtures,
  type TestFixtures,
} from '../helpers/testDb';

describe('GET /api/v1/dispatch/live-drivers', () => {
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

  it('returns drivers with booking info and null location fields for dispatcher', async () => {
    const res = await request(app)
      .get('/api/v1/dispatch/live-drivers')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .expect(200);

    expect(res.body.drivers).toHaveLength(3);
    expect(res.body.drivers[0]).toMatchObject({
      driverCode: 'DRIVER-001',
      bookingCode: 'BOOKING-001',
      bookingStatus: 'active',
      latitude: null,
      longitude: null,
    });
    expect(res.body.drivers[0].startedAt).toEqual(expect.any(String));
  });

  it('forbids driver role from accessing live-drivers with 403', async () => {
    const res = await request(app)
      .get('/api/v1/dispatch/live-drivers')
      .set('Authorization', `Bearer ${driverToken}`)
      .expect(403);

    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});
