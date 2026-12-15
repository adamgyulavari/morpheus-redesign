/**
 * Shows booked on the site (Jegyfoglalás → Saját foglalás): the seats taken, the facts the rules
 * decide on, what the e-mails say about one. A booking is an application of kind "show" with its
 * seats; free ones are booked here, paid ones through the checkout (lib/payments).
 */
import { sql } from '@payloadcms/db-postgres';
import type { Payload, PayloadRequest } from 'payload';

import { showDateLine } from '@/lib/dates';
import { formatHufRange } from '@/lib/format';
import { icsFile } from '@/lib/rooms/ics';
import { at } from '@/lib/rooms/time';
import { priceRange } from '@/lib/seating';
import { venuePlace, venuePlaceLines } from '@/lib/venues';
import { dbOf } from '@/payload/db';
import type { Show } from '@/payload-types';

import type { TargetInfo } from './notify';
import type { ShowFacts } from './rules';
import { seatingOf } from './seats';
import { inList, TAKES_PLACE } from './sql';

/** Seats taken per show (booked, or awaiting payment within the hold). */
export async function seatsTaken(payload: Payload, ids: number[], req?: PayloadRequest): Promise<Map<number, number>> {
  if (!ids.length) return new Map();
  const db = await dbOf(payload, req);
  const { rows } = await db.execute(sql`
    SELECT show_id AS id, coalesce(sum(seats) FILTER (WHERE ${TAKES_PLACE}), 0)::int AS taken
    FROM applications WHERE kind = 'show' AND show_id IN (${inList(ids)})
    GROUP BY show_id`);
  return new Map(rows.map((r) => [Number(r.id), Number(r.taken)]));
}

/** The seats of someone's own hold on a show (still valid): a new checkout replaces it. */
export async function ownHeldSeats(payload: Payload, showId: number, email: string): Promise<number> {
  const db = await dbOf(payload);
  const { rows } = await db.execute(sql`
    SELECT coalesce(sum(seats), 0)::int AS n FROM applications
    WHERE kind = 'show' AND show_id = ${showId} AND lower(email) = ${email.trim().toLowerCase()}
      AND status = 'held' AND hold_until > now()`);
  return Number(rows[0]?.n ?? 0);
}

/** Someone's own unfinished orders on a show (held, also lapsed): a new checkout replaces them. */
export async function ownHeldBookings(
  payload: Payload,
  showId: number,
  who: { userId: number } | { email: string },
): Promise<number[]> {
  const db = await dbOf(payload);
  // an account: by its id (as the one-held-per-show index); a guest: by the address typed in
  const person = 'userId' in who ? sql`user_id = ${who.userId}` : sql`lower(email) = ${who.email.trim().toLowerCase()}`;
  const { rows } = await db.execute(sql`
    SELECT id FROM applications
    WHERE kind = 'show' AND show_id = ${showId} AND ${person} AND status = 'held'`);
  return rows.map((r) => Number(r.id));
}

/** How many tickets the person already has for the show (bookings made, paid or free). */
export async function ownTicketCount(payload: Payload, showId: number, userId: number): Promise<number> {
  const db = await dbOf(payload);
  const { rows } = await db.execute(sql`
    SELECT coalesce(sum(coalesce(seats, 1)), 0) AS n FROM applications
    WHERE kind = 'show' AND show_id = ${showId} AND user_id = ${userId} AND status = 'registered'`);
  return Number(rows[0]?.n ?? 0);
}

/** The stored day (noon, Budapest) and the time: the moment it starts. */
export const showStart = (s: Pick<Show, 'date' | 'time'>) => at(String(s.date).slice(0, 10), s.time);

/** A show booking's calendar file, for its ticket e-mail (bought, free or tiszteletjegy). */
export function showIcs(
  applicationId: number,
  s: Pick<Show, 'date' | 'time'>,
  info: { title: string; place?: string },
) {
  const start = showStart(s);
  return icsFile({
    uid: `application-${applicationId}@morpheus-szinmuhely.hu`,
    start,
    // the length isn't known: an evening's show
    end: new Date(start.getTime() + 2 * 3_600_000),
    summary: `${info.title} — Morpheus Színműhely`,
    location: info.place,
  });
}

/** Booked on the site (and not hidden)? */
export const bookedHere = (s: Pick<Show, 'bookingMode' | 'hidden'>) => s.bookingMode === 'internal' && !s.hidden;

export function showFacts(s: Show, taken: number): ShowFacts {
  return {
    start: showStart(s),
    open: bookedHere(s) && s.booking?.open !== false,
    seats: s.booking?.seats ?? 0,
    taken,
  };
}

/** A ticket's price (0: free registration). */
export const ticketPrice = (s: Pick<Show, 'booking'>) => Math.max(0, Math.round(s.booking?.price ?? 0));

/** The lowest and highest ticket price: a seated show's price categories, else its one price. */
export function ticketPrices(s: Pick<Show, 'bookingMode' | 'booking'>): { min: number; max: number } {
  const base = ticketPrice(s);
  const seating = seatingOf(s);
  return seating?.map.categories?.length ? priceRange(seating.map, base) : { min: base, max: base };
}

/** At most this many tickets in one booking: the show's own limit, else the default (Fizetési beállítások). */
export const maxPerBookingOf = (s: Pick<Show, 'booking'>, fallback: number) => {
  const own = s.booking?.maxPerBooking;
  return typeof own === 'number' && own >= 1 ? Math.round(own) : fallback;
};

/** The show by its public code (its booking link), if it is booked on the site. */
export async function showByCode(payload: Payload, code: string) {
  if (!code || code.length > 32) return null;
  const { docs } = await payload.find({
    collection: 'shows',
    where: { and: [{ code: { equals: code } }, { bookingMode: { equals: 'internal' } }] },
    depth: 1,
    limit: 1,
  });
  return docs[0] ?? null;
}

/** What the e-mails and the checkout say about a booking (depth 1: the production and venue). */
export function showInfo(s: Show, seats?: number): TargetInfo {
  const production = typeof s.production === 'object' ? s.production : null;
  const venue = typeof s.venue === 'object' ? s.venue : null;
  const prices = ticketPrices(s);
  return {
    title: production?.title ?? s.title ?? '',
    when: showDateLine(String(s.date).slice(0, 10), s.time),
    place: venue ? venuePlace(venue) : undefined,
    placeLines: venue ? venuePlaceLines(venue) : undefined,
    price: prices.max ? `${formatHufRange(prices)} / jegy` : undefined,
    seats,
  };
}
