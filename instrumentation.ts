/**
 * Runs once when the Next.js server starts. Initialising Payload here (instead of on the first
 * request) runs pending database migrations at container start-up (`prodMigrations` in
 * payload.config.ts) and starts the scheduled jobs.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ getPayload }, { default: config }] = await Promise.all([import('payload'), import('@payload-config')]);
  // `cron`: the job queue starts with the server (without it, only with the first request through
  // Payload's own routes — the admin, /api/…, an uploaded image — and the e-mails after a payment wait)
  await getPayload({ config, cron: true });
}
