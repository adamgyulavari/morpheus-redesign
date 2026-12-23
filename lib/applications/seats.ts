/**
 * Seated shows: which seats are taken, and the seats a booking claims. Rows of `seat_reservations`
 * (payload/collections/SeatReservations.ts), each a booking's seat; a seat is taken while one of
 * its rows has no expiry (paid, free, tiszteletjegy) or one in the future (being paid for). Seats
 * chosen on the map aren't held: they are checked on the way to the details, and claimed when the
 * booking is saved — under the show's row lock (as the place count), so two people can't end up on
 * one seat.
 */
import { sql } from '@payloadcms/db-postgres';
import { type Payload, type PayloadRequest, ValidationError } from 'payload';

import { describeSeats, inOrder, prepare, type SeatMap, seatLabel, seatMapProblems } from '@/lib/seating';
import { dbOf, type Executor } from '@/payload/db';
import { uiTexts } from '@/payload/ui-texts';
import type { Show } from '@/payload-types';

import { inList } from './sql';

/** A row of seat_reservations that still holds its seat. */
const ACTIVE = sql`(expires_at IS NULL OR expires_at > now())`;

export type Seating = { map: SeatMap; blocked: Set<string> };

/** The show's frozen seat map and blocked seats, when it is seated. */
export function seatingOf(s: Pick<Show, 'bookingMode' | 'booking'> | null | undefined): Seating | null {
  const b = s?.booking;
  if (s?.bookingMode !== 'internal' || b?.seating !== 'seated' || !b.seatMap) return null;
  const map = b.seatMap as unknown as SeatMap;
  if (seatMapProblems(map).length) return null;
  return { map, blocked: new Set((b.blocked ?? []).flatMap((x) => blockedIds(x.seats))) };
}

/** A blocked row's seats: stored as a JSON list of ids. */
export const blockedIds = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** Lock the show's row (the same lock the place count takes). */
export async function lockShow(req: PayloadRequest, showId: number) {
  const db: Executor = await dbOf(req.payload, req);
  const { rows } = await db.execute(sql`SELECT id FROM shows WHERE id = ${showId} FOR UPDATE`);
  return rows.length > 0;
}

/** The seats taken now (sold, given, being paid for) — not counting the bookings in `except`. */
export async function takenSeats(
  payload: Payload,
  showId: number,
  { req, except = [] }: { req?: PayloadRequest; except?: readonly number[] } = {},
): Promise<Set<string>> {
  const db = await dbOf(payload, req);
  const { rows } = await db.execute(sql`
    SELECT DISTINCT seat FROM seat_reservations
    WHERE show_id = ${showId} AND ${ACTIVE}
      ${except.length ? sql`AND (application_id IS NULL OR application_id NOT IN (${inList(except)}))` : sql``}`);
  return new Set(rows.map((r) => String(r.seat)));
}

/** Seats someone has (its rows that hold): for the "already sold" checks of the show's form. */
export async function seatsInUse(req: PayloadRequest, showId: number): Promise<Set<string>> {
  return takenSeats(req.payload, showId, { req });
}

/**
 * The seats a booking has or may still get: ones held or sold now, and a held booking's lapsed ones
 * (its payment may still arrive and claim them back).
 */
export async function seatsOfBookings(req: PayloadRequest, showId: number): Promise<Set<string>> {
  const db = await dbOf(req.payload, req);
  const { rows } = await db.execute(sql`
    SELECT DISTINCT r.seat FROM seat_reservations r JOIN applications a ON a.id = r.application_id
    WHERE r.show_id = ${showId} AND (${ACTIVE} OR a.status = 'held')`);
  return new Set(rows.map((r) => String(r.seat)));
}

export type SeatCheck = { ok: true } | { ok: false; taken: string[] } | { ok: false; reason: 'closed' };

/**
 * Can these seats be had now (they exist, aren't blocked, nobody has them)? Only a check — nothing
 * is held; the booking claims them when it is saved. `except`: bookings whose seats count as free
 * (the person's own unfinished order, which a new one replaces).
 */
export async function checkSeats(
  payload: Payload,
  show: Show,
  seats: readonly string[],
  { req, except }: { req?: PayloadRequest; except?: readonly number[] } = {},
): Promise<SeatCheck> {
  const seating = seatingOf(show);
  if (!seating) return { ok: false, reason: 'closed' };
  const known = new Set(seating.map.seats.map((s) => s.id));
  const wanted = [...new Set(seats)];
  const bad = wanted.filter((id) => !known.has(id) || seating.blocked.has(id));
  if (!wanted.length || bad.length) return { ok: false, taken: bad };
  const taken = await takenSeats(payload, show.id, { req, except });
  const clash = wanted.filter((id) => taken.has(id));
  return clash.length ? { ok: false, taken: clash } : { ok: true };
}

/** The Applications hook refused a seated booking's seats (someone else has some of them). */
export const seatsRefused = (err: unknown) =>
  err instanceof ValidationError && (err.data?.errors ?? []).some((e: { path?: string }) => e.path === 'tickets');

/** What the picker needs: the seats it can't have (taken, blocked). */
export async function seatState(payload: Payload, show: Show, except?: readonly number[]) {
  const seating = seatingOf(show);
  if (!seating) return null;
  const taken = await takenSeats(payload, show.id, { except });
  return { unavailable: [...new Set([...taken, ...seating.blocked])] };
}

/** Every seat row of a booking (also the ones that ran out): its seats, most recent first. */
export async function seatsOfApplication(payload: Payload, applicationId: number, req?: PayloadRequest) {
  const db = await dbOf(payload, req);
  const { rows } = await db.execute(sql`
    SELECT seat, (expires_at IS NULL OR expires_at > now()) AS active FROM seat_reservations
    WHERE application_id = ${applicationId} ORDER BY id DESC`);
  const bySeat = new Map<string, boolean>();
  for (const r of rows) if (!bySeat.has(String(r.seat))) bySeat.set(String(r.seat), Boolean(r.active));
  return [...bySeat].map(([seat, active]) => ({ seat, active }));
}

/**
 * What a booking can have of its seats (under the show's lock), in the order it should get them:
 * the ones it still has, then the ones just chosen on the map (`chosen`), then its lapsed ones (a
 * late payment gets them back if they are still free) — less the ones someone else has or staff
 * blocked.
 */
export async function claimableSeats(
  req: PayloadRequest,
  show: Show,
  {
    applicationId,
    chosen = [],
    reseat = false,
  }: { applicationId?: number; chosen?: readonly string[]; reseat?: boolean },
): Promise<string[]> {
  const seating = seatingOf(show);
  if (!seating) return [];
  await lockShow(req, show.id);
  // reseat: the chosen ones only (its other seats are let go)
  const own = applicationId && !reseat ? await seatsOfApplication(req.payload, applicationId, req) : [];
  const wanted = [
    ...new Set([
      ...own.filter((r) => r.active).map((r) => r.seat),
      ...chosen,
      ...own.filter((r) => !r.active).map((r) => r.seat),
    ]),
  ];
  if (!wanted.length) return [];
  const taken = await takenSeats(req.payload, show.id, { req, except: applicationId ? [applicationId] : [] });
  const known = new Set(seating.map.seats.map((s) => s.id));
  return wanted.filter((id) => known.has(id) && !taken.has(id) && !seating.blocked.has(id));
}

/** Seat ids in reading order (the tickets come out seat by seat). */
export function readingOrder(show: Show, ids: readonly string[]): string[] {
  const seating = seatingOf(show);
  return seating ? inOrder(prepare(seating.map), ids).map((s) => s.id) : [...ids];
}

/**
 * After a booking is saved: its seats follow its status. Held — until the hold ends; registered —
 * for good; anything else — let go (`seats` empty). The seats it doesn't keep end now.
 */
export async function syncSeats(
  req: PayloadRequest,
  showId: number,
  applicationId: number,
  { seats, until, now = new Date() }: { seats: string[]; until: Date | null; now?: Date },
) {
  const db = await dbOf(req.payload, req);
  const stamp = now.toISOString();
  const end = until ? until.toISOString() : null;
  await db.execute(sql`
    UPDATE seat_reservations SET expires_at = ${stamp}, updated_at = ${stamp}
    WHERE application_id = ${applicationId} AND ${ACTIVE}
      ${seats.length ? sql`AND seat NOT IN (${inList(seats)})` : sql``}`);
  if (!seats.length) return;
  // the kept ones: its newest row of each seat gets the time (a lapsed one comes back); new ones a row
  const { rows } = await db.execute(sql`
    UPDATE seat_reservations SET expires_at = ${end}, updated_at = ${stamp}
    WHERE id IN (
      SELECT DISTINCT ON (seat) id FROM seat_reservations
      WHERE application_id = ${applicationId} AND seat IN (${inList(seats)})
      ORDER BY seat, id DESC)
    RETURNING seat`);
  const have = new Set(rows.map((r) => String(r.seat)));
  for (const seat of seats.filter((id) => !have.has(id)))
    await db.execute(sql`
      INSERT INTO seat_reservations (show_id, seat, application_id, expires_at, updated_at, created_at)
      VALUES (${showId}, ${seat}, ${applicationId}, ${end}, ${stamp}, ${stamp})`);
}

/** A booking deleted by staff: its seats go free (the rows would lose their booking but keep the seat). */
export async function forgetApplicationSeats(req: PayloadRequest, applicationId: number) {
  const db = await dbOf(req.payload, req);
  await db.execute(sql`DELETE FROM seat_reservations WHERE application_id = ${applicationId}`);
}

/** A show deleted: its seat rows go with it. */
export async function forgetShowSeats(req: PayloadRequest, showId: number) {
  const db = await dbOf(req.payload, req);
  await db.execute(sql`DELETE FROM seat_reservations WHERE show_id = ${showId}`);
}

/**
 * The tickets' seats in words ("Földszint bal oldal, 3. sor, 1. szék"), in the tickets' order; a
 * ticket still without one (a late payment's) says so. Null: the show isn't seated.
 */
export async function seatLabels(
  payload: Payload,
  show: Show,
  seatIds: readonly (string | null | undefined)[],
): Promise<string[] | null> {
  const seating = seatingOf(show);
  if (!seating) return null;
  const p = prepare(seating.map);
  const t = (await uiTexts(payload)).seating;
  return seatIds.map((id) => {
    const seat = id ? p.byId.get(id) : undefined;
    return seat ? seatLabel(seat, t) : t.ticketNoSeat;
  });
}

/**
 * The seats in words for an e-mail's "Jegyek" row, a line per row. Without numbered seats: how the
 * seats go (Szabad helyfoglalás); undefined when seated but none chosen yet.
 */
export async function seatLines(payload: Payload, show: Show, seatIds: readonly (string | null | undefined)[]) {
  const seating = seatingOf(show);
  if (!seating) return [(await uiTexts(payload)).showBooking.generalSeating];
  const ids = seatIds.filter((id): id is string => Boolean(id));
  if (!ids.length) return undefined;
  return describeSeats(prepare(seating.map), ids, (await uiTexts(payload)).seating);
}

/** Who has each taken seat, for the admin's map: the booking's id. Free seats aren't listed. */
export async function seatOwners(payload: Payload, showId: number): Promise<Record<string, number>> {
  const db = await dbOf(payload);
  const { rows } = await db.execute(sql`
    SELECT DISTINCT ON (seat) seat, application_id FROM seat_reservations
    WHERE show_id = ${showId} AND application_id IS NOT NULL AND ${ACTIVE}
    ORDER BY seat, id DESC`);
  return Object.fromEntries(rows.map((r) => [String(r.seat), Number(r.application_id)]));
}

/**
 * Staff block seats (not for sale) or let blocked ones go, from the admin's map. Saved on the show,
 * whose hooks check them (payload/collections/show-seating.ts: a seat someone has can't be blocked).
 */
export async function changeBlocked(
  payload: Payload,
  showId: number,
  change: { block: string[]; note?: string } | { unblock: string[] },
) {
  const show = await payload.findByID({ collection: 'shows', id: showId, depth: 0 });
  const seating = seatingOf(show);
  if (!seating || !show.booking) throw new Error('Ez az előadás nem számozott helyes.');
  let rows = (show.booking.blocked ?? []).map((b) => ({ id: b.id, note: b.note, seats: blockedIds(b.seats) }));
  if ('unblock' in change) {
    const off = new Set(change.unblock);
    rows = rows.map((b) => ({ ...b, seats: b.seats.filter((id) => !off.has(id)) })).filter((b) => b.seats.length);
  } else {
    const seats = [...new Set(change.block)].filter((id) => !seating.blocked.has(id));
    if (seats.length) rows.push({ id: undefined, note: change.note?.trim() || null, seats });
  }
  await payload.update({ collection: 'shows', id: showId, data: { booking: { ...show.booking, blocked: rows } } });
}
