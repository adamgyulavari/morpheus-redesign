/**
 * The environment of the end-to-end runs: their own database (next to the development one), Mailpit
 * for the e-mails, the mock payment provider, and their own build (.next-e2e) on port 3100.
 * In CI the same services run as containers (.github/workflows/e2e.yml).
 */
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3100);
export const E2E_URL = `http://localhost:${E2E_PORT}`;
export const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://localhost:8025';

const DB = process.env.E2E_DATABASE_URL ?? 'postgres://morpheus:morpheus@localhost:5433/morpheus_e2e';

export const e2eEnv = {
  DATABASE_URL: DB,
  PAYLOAD_SECRET: 'e2e-secret-not-for-anything-real',
  NEXT_PUBLIC_SERVER_URL: E2E_URL,
  NEXT_DIST_DIR: '.next-e2e',
  PORT: String(E2E_PORT),
  PAYMENT_PROVIDER: 'mock',
  INVOICING_MODE: 'off',
  SMTP_HOST: process.env.SMTP_HOST ?? 'localhost',
  SMTP_PORT: process.env.SMTP_PORT ?? '1025',
  SMTP_USER: '',
  SMTP_PASS: '',
  EMAIL_FROM: 'noreply@e2e.test',
  EMAIL_FROM_NAME: 'Morpheus E2E',
  ADMIN_EMAIL: 'admin@e2e.test',
  ADMIN_PASSWORD: 'e2e-admin-password',
  // the job queue every 5 seconds instead of every minute (the e-mails after a payment)
  JOBS_CRON: '*/5 * * * * *',
  NOINDEX: 'true',
  S3_BUCKET: '',
  BARION_PIXEL_ID: '',
  GOOGLE_CLIENT_ID: '',
  FACEBOOK_PAGE_TOKEN: '',
} satisfies Record<string, string>;
