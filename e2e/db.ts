/**
 * A fresh end-to-end database: dropped and created again, migrated, seeded (e2e/seed.ts).
 * `npm run e2e:db`; every Playwright run does it first (global-setup.ts), and a server starting for
 * the first time with --if-missing (its build reads the database).
 */
import { execSync } from 'node:child_process';

import pg from 'pg';

import { e2eEnv } from './env';

/** `ifMissing`: only when there is no such database yet (the server's first start). */
export async function freshDatabase({ ifMissing = false } = {}) {
  const url = new URL(e2eEnv.DATABASE_URL);
  const name = url.pathname.slice(1);
  const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).toString() });
  await admin.connect();
  const exists = (await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])).rowCount;
  if (ifMissing && exists) return void (await admin.end());
  await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
  const env = { ...process.env, ...e2eEnv, NODE_OPTIONS: '--no-deprecation' };
  execSync('npx payload migrate', { env, stdio: 'inherit' });
  execSync('npx payload run e2e/seed.ts', { env, stdio: 'inherit' });
}

if (import.meta.url === `file://${process.argv[1]}`)
  await freshDatabase({ ifMissing: process.argv.includes('--if-missing') });
