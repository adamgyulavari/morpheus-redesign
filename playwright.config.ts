import { defineConfig, devices } from '@playwright/test';

import { E2E_URL, e2eEnv } from './e2e/env';

/**
 * End-to-end tests (e2e/): the real app, its own database and build (e2e/env.ts), mock payments,
 * Mailpit for the e-mails. `npm run e2e` (needs `npm run db:up`); README → Tests.
 * E2E_DEV=1 runs them against `next dev` instead of a production build (quicker while writing tests).
 */
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  // the tests share one database: each uses its own e-mail address and seats, but runs one at a time
  // per file; files run in parallel
  fullyParallel: false,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: E2E_URL,
    locale: 'hu-HU',
    timezoneId: 'Europe/Budapest',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, grepInvert: /@phone/ },
    { name: 'phone', use: { ...devices['Pixel 7'] }, grep: /@phone/ },
  ],
  webServer: {
    // a database first if there is none (the build reads it); every run resets it (global-setup.ts)
    command: `npx tsx e2e/db.ts --if-missing && ${process.env.E2E_DEV ? 'npx next dev -p $PORT' : 'npm run build && npm run start'}`,
    url: `${E2E_URL}/belepes`,
    env: { ...e2eEnv, ...(process.env.E2E_DEV ? { NEXT_DIST_DIR: '.next-e2e-dev' } : {}) },
    reuseExistingServer: !process.env.CI,
    timeout: 600_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
