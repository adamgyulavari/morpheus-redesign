/**
 * The public address of the site (NEXT_PUBLIC_SERVER_URL), read when the server runs.
 * Next.js inlines `process.env.NEXT_PUBLIC_…` — even `process.env['NEXT_PUBLIC_…']` — at build
 * time, and the Docker build has no environment, so the name is assembled at runtime.
 */
export function serverUrl(): string {
  const name = ['NEXT', 'PUBLIC', 'SERVER', 'URL'].join('_');
  return (process.env[name] ?? '').replace(/\/+$/, '');
}

/**
 * A copy that isn't the live site: `dev` (npm run dev) or `staging` (SITE_ENV=staging on the staging
 * app); null on the live site. Read at runtime, like the rest. Missing on staging only hides the
 * marker — it never appears on the live site by mistake.
 */
export function testSite(): 'dev' | 'staging' | null {
  if (process.env.NODE_ENV !== 'production') return 'dev';
  return process.env.SITE_ENV === 'staging' ? 'staging' : null;
}
