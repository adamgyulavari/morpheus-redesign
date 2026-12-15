/**
 * Paid after the hold ran out, and some of the chosen seats went meanwhile: the booking keeps its
 * tickets (the money stays), the tickets without a seat get one here — chosen by the person on the
 * map (/fiokom/jegyek/<uid>/helyek), as many as are missing. The e-mail after the payment links it.
 */
import type { Payload } from 'payload';
import type { SeatMap } from '@/lib/seating';
import { relId } from '@/payload/rel';
import type { Application, Show } from '@/payload-types';

import { checkSeats, lockShow, seatingOf, seatState } from './seats';
import { inTransaction } from './server';

/** The seats its tickets have (the ones without a seat left out). */
export const seatsKept = (a: Pick<Application, 'tickets'>) =>
  (a.tickets ?? []).flatMap((t) => (t.seat ? [t.seat] : []));

/** How many of the booking's tickets have no seat yet. */
export const seatsMissing = (a: Pick<Application, 'tickets'>) => (a.tickets ?? []).filter((t) => !t.seat).length;

/**
 * What its tickets were paid as, per price category (`''`: the show's own price): its order's lines
 * for the show. Null: not known, or one price for all (any seat will do).
 */
export async function paidCategories(payload: Payload, a: Application): Promise<Map<string, number> | null> {
  const orderId = relId(a.order);
  const order = orderId
    ? await payload.findByID({ collection: 'orders', id: orderId, depth: 0, disableErrors: true, overrideAccess: true })
    : null;
  const lines = (order?.items ?? []).filter((i) => i.show === relId(a.show));
  if (!lines.some((i) => i.category)) return null;
  const quota = new Map<string, number>();
  for (const i of lines) quota.set(i.category ?? '', (quota.get(i.category ?? '') ?? 0) + (i.quantity ?? 0));
  return quota;
}

/** Do these seats match the categories paid for (as many in each)? */
export function matchesPaid(map: SeatMap, seats: readonly string[], quota: Map<string, number> | null): boolean {
  if (!quota) return true;
  const categoryOf = new Map(map.seats.map((s) => [s.id, s.category ?? '']));
  const chosen = new Map<string, number>();
  for (const id of seats) chosen.set(categoryOf.get(id) ?? '', (chosen.get(categoryOf.get(id) ?? '') ?? 0) + 1);
  return chosen.size === quota.size && [...quota].every(([k, n]) => chosen.get(k) === n);
}

/** "2 × A, 1 × B": the categories paid for, by their names. */
export function quotaText(map: SeatMap, quota: Map<string, number>): string {
  const name = (id: string) => map.categories?.find((c) => c.id === id)?.name ?? 'egyéb';
  return [...quota].map(([id, n]) => `${n} × ${name(id)}`).join(', ');
}

/**
 * The paid categories when they can still be had (enough free seats in each, its own counting as
 * free); null otherwise — a category sold out meanwhile: any seats will do rather than none.
 */
export function usableQuota(
  map: SeatMap,
  quota: Map<string, number> | null,
  unavailable: ReadonlySet<string>,
): Map<string, number> | null {
  if (!quota) return null;
  const free = new Map<string, number>();
  for (const s of map.seats)
    if (!unavailable.has(s.id)) free.set(s.category ?? '', (free.get(s.category ?? '') ?? 0) + 1);
  return [...quota].every(([k, n]) => (free.get(k) ?? 0) >= n) ? quota : null;
}

/** The seats of categories not paid for (to grey out on the map). */
export function outsideQuota(map: SeatMap, quota: Map<string, number> | null): string[] {
  if (!quota) return [];
  return map.seats.filter((s) => !quota.get(s.category ?? '')).map((s) => s.id);
}

/** The person's paid booking on a seated show that still has tickets without a seat; null otherwise. */
export async function bookingWithoutSeats(payload: Payload, uid: string, userId: number) {
  const { docs } = await payload.find({
    collection: 'applications',
    where: { uid: { equals: uid } },
    depth: 0,
    limit: 1,
    overrideAccess: true,
  });
  const a = docs[0];
  if (a?.kind !== 'show' || relId(a.user) !== userId || a.status !== 'registered') return null;
  const missing = seatsMissing(a);
  if (!missing) return null;
  const show = await payload.findByID({ collection: 'shows', id: relId(a.show) ?? 0, depth: 1, disableErrors: true });
  const seating = seatingOf(show);
  if (!show || !seating) return null;
  const quota = await paidCategories(payload, a);
  return { a, show, seating, missing, kept: seatsKept(a), total: (a.tickets ?? []).length, quota };
}

/**
 * The map's seats it can't have: others' and blocked ones (its own are free to choose again: the
 * party can move to sit together), and the ones of price categories it didn't pay for.
 */
export async function lateSeatState(
  payload: Payload,
  found: NonNullable<Awaited<ReturnType<typeof bookingWithoutSeats>>>,
): Promise<{ unavailable: string[] } | null> {
  const state = await seatState(payload, found.show, [found.a.id]);
  if (!state) return null;
  const quota = usableQuota(found.seating.map, found.quota, new Set(state.unavailable));
  return { unavailable: [...new Set([...state.unavailable, ...outsideQuota(found.seating.map, quota)])] };
}

export type LateSeatsResult = { ok: true } | { ok: false; taken?: string[]; closed?: boolean; categories?: boolean };

/**
 * The booking's seats chosen again — all of them (so the party can sit together): checked and
 * claimed in one transaction, under the show's lock. Its own seats count as free; the ones not
 * chosen again are let go. A ticket keeps its seat if chosen again, the others get the new ones.
 */
export async function giveLateSeats(
  payload: Payload,
  a: Application,
  show: Show,
  seats: readonly string[],
): Promise<LateSeatsResult> {
  const wanted = [...new Set(seats)];
  if (wanted.length !== (a.tickets ?? []).length) return { ok: false };
  // seats in price categories: as many in each as were paid for
  const seating = seatingOf(show);
  if (seating) {
    const state = await seatState(payload, show, [a.id]);
    const quota = usableQuota(seating.map, await paidCategories(payload, a), new Set(state?.unavailable ?? []));
    if (!matchesPaid(seating.map, wanted, quota)) return { ok: false, categories: true };
  }
  return inTransaction(payload, async (req) => {
    if (!(await lockShow(req, show.id))) return { ok: false, closed: true };
    const check = await checkSeats(payload, show, wanted, { req, except: [a.id] });
    if (!check.ok) return 'reason' in check ? { ok: false, closed: true } : { ok: false, taken: check.taken };
    const saved = await payload.update({
      collection: 'applications',
      id: a.id,
      data: { seats: a.seats },
      req,
      overrideAccess: true,
      context: { seatIds: wanted, reseat: true },
    });
    // (should not happen: checked under the lock) — undone with the transaction
    if (seatsMissing(saved)) throw new Error('late seats: not every ticket got a seat');
    return { ok: true };
  });
}
