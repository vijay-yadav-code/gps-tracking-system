import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const cliPath = require.resolve('node-pg-migrate/bin/node-pg-migrate');
const userArgs = process.argv.slice(2);
const args = [...userArgs, '-m', path.join('src', 'db', 'migrations')];

const result = spawnSync(process.execPath, [cliPath, ...args], {
  stdio: 'inherit',
  env: process.env,
});

if (result.error) {
  process.stderr.write(`${result.error.message}\n`);
  process.exit(1);
}

process.exit(result.status ?? 1);
