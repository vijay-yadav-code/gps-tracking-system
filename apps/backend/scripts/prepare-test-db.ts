import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { Client } from 'pg';

function resolveTestDatabaseUrl(): string {
  if (process.env.DATABASE_URL_TEST) {
    return process.env.DATABASE_URL_TEST;
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL_TEST or DATABASE_URL must be set');
  }
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = '/gps_tracking_test';
  return url.toString();
}

async function prepareTestDb() {
  const testDbUrl = resolveTestDatabaseUrl();
  const parsed = new URL(testDbUrl);
  const dbName = parsed.pathname.replace(/^\//, '');

  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to prepare non-test database: "${dbName}"`);
  }

  const adminUrl = new URL(testDbUrl);
  adminUrl.pathname = '/postgres';

  const client = new Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    const existsRes = await client.query<{ exists: number }>(
      'SELECT 1 AS exists FROM pg_database WHERE datname = $1',
      [dbName]
    );

    if (existsRes.rows.length === 0) {
      const escapedDbName = dbName.replace(/"/g, '""');
      await client.query(`CREATE DATABASE "${escapedDbName}"`);
      process.stdout.write(`Created test database "${dbName}"\n`);
    }
  } finally {
    await client.end();
  }

  const cliPath = require.resolve('node-pg-migrate/bin/node-pg-migrate');
  const result = spawnSync(
    process.execPath,
    [cliPath, 'up', '-m', path.join('src', 'db', 'migrations')],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        DATABASE_URL: testDbUrl,
      },
    }
  );

  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

prepareTestDb().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
