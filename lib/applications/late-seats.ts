/**
 * Paid after the hold ran out, and some of the chosen seats went meanwhile: the booking keeps its
 * tickets (the money stays), the tickets without a seat get one here — chosen by the person on the
 * map (/fiokom/jegyek/<uid>/helyek), as many as are missing. The e-mail after the payment links it.
 */
import type { Payload } from 'payload';

import { relId } from '@/payload/rel';
import type { Application, Show } from '@/payload-types';

import { checkSeats, lockShow, seatingOf } from './seats';
import { inTransaction } from './server';

/** The seats its tickets have (the ones without a seat left out). */
export const seatsKept = (a: Pick<Application, 'tickets'>) =>
  (a.tickets ?? []).flatMap((t) => (t.seat ? [t.seat] : []));

/** How many of the booking's tickets have no seat yet. */
export const seatsMissing = (a: Pick<Application, 'tickets'>) => (a.tickets ?? []).filter((t) => !t.seat).length;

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
  return { a, show, seating, missing, kept: seatsKept(a), total: (a.tickets ?? []).length };
}

export type LateSeatsResult = { ok: true } | { ok: false; taken?: string[]; closed?: boolean };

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
