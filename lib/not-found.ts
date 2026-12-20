import 'server-only';

import { notFound, permanentRedirect, redirect } from 'next/navigation';

import { getRedirect } from './data';

/** For a path with no page: follow a redirect (Átirányítások) if there is one, otherwise 404. */
export async function redirectOrNotFound(path: string): Promise<never> {
  const target = await getRedirect(path);
  if (!target) notFound();
  return target.permanent ? permanentRedirect(target.href) : redirect(target.href);
}

/**
 * For a production's date page (/repertoar/<slug>/<date>) with no production: a redirect of the
 * production (e.g. after a rename) keeps the date when it leads to another production page;
 * otherwise one for the date's own address, or the production's as it is; otherwise 404.
 */
export async function redirectDateOrNotFound(slug: string, date: string): Promise<never> {
  const production = await getRedirect(`/repertoar/${slug}`);
  const target =
    production && /^\/repertoar\/[^/]+\/?$/.test(production.href)
      ? { ...production, href: `${production.href.replace(/\/$/, '')}/${date}` }
      : ((await getRedirect(`/repertoar/${slug}/${date}`)) ?? production);
  if (!target) notFound();
  return target.permanent ? permanentRedirect(target.href) : redirect(target.href);
}
