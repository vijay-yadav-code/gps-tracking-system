import request from 'supertest';
import { app } from '../../src/app';
import { pool } from '../../src/db/pool';
import {
  closeDatabase,
  resetDatabase,
  seedTestFixtures,
  type TestFixtures,
} from '../helpers/testDb';

describe('Auth integration', () => {
  let fixtures: TestFixtures;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await seedTestFixtures();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('logs in offline driver, returns driverCode & name, and sets status to available', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: fixtures.driver3Email, password: fixtures.password })
      .expect(200);

    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({
      id: expect.any(String),
      role: 'driver',
      name: 'Driver Three',
      driverId: fixtures.driver3Id,
      driverCode: 'DRIVER-003',
    });

    const driverRow = await pool.query<{ status: string }>(
      'SELECT status FROM drivers WHERE id = $1',
      [fixtures.driver3Id]
    );
    expect(driverRow.rows[0].status).toBe('available');
  });

  it('sets offline driver with active booking to on_trip on login', async () => {
    await pool.query(`UPDATE drivers SET status = 'offline' WHERE id = $1`, [
      fixtures.driver1Id,
    ]);

    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: fixtures.driver1Email, password: fixtures.password })
      .expect(200);

    const driverRow = await pool.query<{ status: string }>(
      'SELECT status FROM drivers WHERE id = $1',
      [fixtures.driver1Id]
    );
    expect(driverRow.rows[0].status).toBe('on_trip');
  });

  it('rejects wrong password with 401', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: fixtures.driver1Email, password: 'wrong-password' })
      .expect(401);

    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns current user on /auth/me and rejects missing/invalid tokens', async () => {
    await request(app).get('/api/v1/auth/me').expect(401);
    await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401);

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: fixtures.driver1Email, password: fixtures.password })
      .expect(200);

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.token}`)
      .expect(200);

    expect(meRes.body.user.driverCode).toBe('DRIVER-001');
    expect(meRes.body.user.name).toBe('Driver One');
  });

  it('sets driver status back to offline on POST /auth/logout', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: fixtures.driver3Email, password: fixtures.password })
      .expect(200);

    await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${loginRes.body.token}`)
      .expect(200, { ok: true });

    const driverRow = await pool.query<{ status: string }>(
      'SELECT status FROM drivers WHERE id = $1',
      [fixtures.driver3Id]
    );
    expect(driverRow.rows[0].status).toBe('offline');
  });
});
