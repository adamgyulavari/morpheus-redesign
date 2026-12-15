'use server';

/**
 * The seat picker of a seated show (/fizetes/eloadas/<code>): what can't be had now, and the check
 * on the way to the details. Nothing is held: the order claims the seats when it is placed (and if
 * they went meanwhile, the page goes back to the map with the details kept).
 */
import { headers } from 'next/headers';

import { bookingWithoutSeats, giveLateSeats, lateSeatState, quotaText } from '@/lib/applications/late-seats';
import { canBookShow } from '@/lib/applications/rules';
import { checkSeats, seatState } from '@/lib/applications/seats';
import { maxPerBookingOf, ownHeldBookings, seatsTaken, showByCode, showFacts } from '@/lib/applications/shows';
import { getCurrentUser, payloadClient } from '@/lib/auth';
import { fill } from '@/lib/format';
import { say } from '@/lib/messages';
import { allow, clientIp } from '@/payload/magic-link';
import { uiTexts } from '@/payload/ui-texts';

import { cancelOrder } from './order-page';
import { billingSettings } from './settings';
import { rememberedApplications, unfinishedOrder } from './unfinished';

/** Checks per minute from one address (one per "Tovább"). */
const MAX_CHECKS_PER_IP = 40;

export type SeatView = { unavailable: string[] };
type Failure = { ok: false; error: string; taken?: string[] };

/** The seats taken (and blocked) now — the picker's refresh. */
export async function seatStateAction(code: string): Promise<SeatView | null> {
  const payload = await payloadClient();
  const show = await showByCode(payload, code);
  return show ? seatState(payload, show) : null;
}

/** "Tovább": are the chosen seats (still) free? Only a check: the order claims them. */
export async function checkSeatsAction(code: string, seats: string[]): Promise<{ ok: true } | Failure> {
  const payload = await payloadClient();
  const ui = await uiTexts(payload);
  if (!allow(`seat-check-ip:${clientIp(await headers())}`, MAX_CHECKS_PER_IP))
    return { ok: false, error: ui.checkoutErrors.tooMany };
  const show = await showByCode(payload, code);
  if (!show || !Array.isArray(seats) || seats.some((s) => typeof s !== 'string'))
    return { ok: false, error: ui.checkoutErrors.invalid };
  const maxPerBooking = maxPerBookingOf(show, (await billingSettings(payload)).showDefaults.maxPerBooking);
  const taken = (await seatsTaken(payload, [show.id])).get(show.id) ?? 0;
  // the count rule as at the checkout (open, not past, not more than one booking may have)
  const verdict = canBookShow(showFacts(show, 0), seats.length, maxPerBooking, new Date());
  if (!verdict.ok) return { ok: false, error: say(ui.signupRules, verdict) };
  if (taken >= (show.booking?.seats ?? 0)) return { ok: false, error: ui.checkoutErrors.showSoldOut };
  const viewer = await getCurrentUser();
  const r = await checkSeats(payload, show, seats, {
    except: viewer
      ? await ownHeldBookings(payload, show.id, { userId: viewer.id })
      : await rememberedApplications(payload),
  });
  if (r.ok) return r;
  if ('reason' in r) return { ok: false, error: ui.showBooking.closed };
  return { ok: false, error: ui.seating.gone, taken: r.taken };
}

/** "Másik helyet választok" on an unfinished order: it is given up, the map opens. */
export async function dropUnfinishedAction(code: string): Promise<void> {
  const payload = await payloadClient();
  const show = await showByCode(payload, code);
  const unfinished = show ? await unfinishedOrder(payload, show, await getCurrentUser()) : null;
  if (unfinished) await cancelOrder(payload, unfinished.token);
}

/** The late seat page's map, refreshed: the booking's own seats count as free (it chooses them again). */
export async function lateSeatStateAction(uid: string): Promise<SeatView | null> {
  const user = await getCurrentUser();
  if (!user || typeof uid !== 'string') return null;
  const payload = await payloadClient();
  const found = await bookingWithoutSeats(payload, uid, user.id);
  return found ? lateSeatState(payload, found) : null;
}

/** Paid late, seats gone: the new seats for the tickets without one (lib/applications/late-seats). */
export async function lateSeatsAction(uid: string, seats: string[]): Promise<{ ok: true } | Failure> {
  const payload = await payloadClient();
  const ui = await uiTexts(payload);
  const user = await getCurrentUser();
  if (!user || typeof uid !== 'string' || !Array.isArray(seats) || seats.some((s) => typeof s !== 'string'))
    return { ok: false, error: ui.checkoutErrors.invalid };
  const found = await bookingWithoutSeats(payload, uid, user.id);
  if (!found) return { ok: false, error: ui.checkoutErrors.invalid };
  const r = await giveLateSeats(payload, found.a, found.show, seats);
  if (r.ok) return r;
  if (r.closed) return { ok: false, error: ui.showBooking.closed };
  if (r.categories)
    return {
      ok: false,
      error: fill(ui.seating.lateCategories, {
        categories: found.quota ? quotaText(found.seating.map, found.quota) : '',
      }),
    };
  return r.taken ? { ok: false, error: ui.seating.gone, taken: r.taken } : { ok: false, error: ui.seating.choose };
}
