/**
 * A production page opened on one of its dates: /repertoar/az-egerfogo/2027-02-06-dunakeszi puts
 * that date in the hero card. The part after the production is the date and the town (the venue's
 * short name when it has no town); a time is added only when the production plays twice there
 * that day (2027-02-06-dunakeszi-1500), and the venue's short name when two of those are at the
 * same time, in two halls of one town (2027-02-06-budapest-1900-kisszinpad).
 */
import { slugify } from './slugify';
import type { ShowWithRelations } from './types';

type Dated = Pick<ShowWithRelations, 'date' | 'time'> & {
  venue: Pick<ShowWithRelations['venue'], 'shortName' | 'name' | 'address'>;
};

const place = (s: Dated) => slugify(s.venue.address.city || s.venue.shortName || s.venue.name) || 'helyszin';
const dayAndPlace = (s: Dated) => `${s.date}-${place(s)}`;
const withTime = (s: Dated) => `${dayAndPlace(s)}-${s.time.replace(/\D/g, '')}`;
const withHall = (s: Dated) => `${withTime(s)}-${slugify(s.venue.shortName || s.venue.name) || 'terem'}`;

/** The date's part of the path, among the production's other dates. */
export function showKey(show: Dated, siblings: readonly Dated[]): string {
  const others = siblings.filter((s) => s !== show);
  if (!others.some((s) => dayAndPlace(s) === dayAndPlace(show))) return dayAndPlace(show);
  if (!others.some((s) => withTime(s) === withTime(show))) return withTime(show);
  return withHall(show);
}

/** The production's date a path part names, or undefined (a past date, a typo). */
export function showByKey<T extends Dated>(shows: readonly T[], key: string): T | undefined {
  // its own key; then a shorter one made before another show was added that day: the earliest such
  return (
    shows.find((s) => showKey(s, shows) === key) ??
    shows.find((s) => dayAndPlace(s) === key || withTime(s) === key || withHall(s) === key)
  );
}

/** The production page on that date. */
export function showPath(productionSlug: string, show: Dated, siblings: readonly Dated[]): string {
  return `/repertoar/${productionSlug}/${showKey(show, siblings)}`;
}
