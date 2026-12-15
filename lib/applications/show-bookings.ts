/**
 * Booking a free show (price 0) on the site: the seats are taken at once (no payment), under the
 * capacity lock of the Applications collection. Paid tickets go through the checkout
 * (lib/payments/checkout.ts checkoutShow). Cancelling: cancelOwn (free bookings only). The admin's
 * ticket list of a show: showTicketList.
 */
import type { Payload } from 'payload';
import { formatHufRange } from '@/lib/format';
import { say } from '@/lib/messages';
import { billingSettings } from '@/lib/payments/settings';
import { errorMessage } from '@/lib/rooms/server';
import { prepare, seatLabel } from '@/lib/seating';
import { relId } from '@/payload/rel';
import { uiTexts } from '@/payload/ui-texts';
import type { Application, Show, User } from '@/payload-types';
import { APPLICATION_KINDS } from './labels';
import { seatsMissing } from './late-seats';
import { sendShowRegistered, sendStaffNew } from './notify';
import { canBookShow, takesPlace } from './rules';
import { blockedIds, checkSeats, seatingOf, seatLines, seatOwners, seatsRefused } from './seats';
import { type ApplicantInput, applicantFor, type Result, validateInput } from './server';
import { applicationSettings } from './settings';

import {
  maxPerBookingOf,
  seatsTaken,
  showFacts,
  showIcs,
  showInfo,
  showStart,
  ticketPrice,
  ticketPrices,
} from './shows';
import { ticketImages, ticketPath } from './tickets';

export type ShowBookingInput = ApplicantInput & {
  showId: number;
  seats: number;
  /** A seated show: the seats chosen on the map (claimed when the booking is saved). */
  seatIds?: string[];
};

/** A seated show: the chosen seats, if they are the right number and still free (an error otherwise). */
async function chosenSeats(payload: Payload, show: Show, input: ShowBookingInput, choose: string, gone: string) {
  const ids = [...new Set(input.seatIds ?? [])];
  if (ids.length !== input.seats) return { error: choose };
  const check = await checkSeats(payload, show, ids);
  return check.ok ? { ids } : { error: gone };
}

export async function bookFreeShow(
  payload: Payload,
  viewer: User | null,
  input: ShowBookingInput,
  now = new Date(),
): Promise<Result<{ applicationId: number }> | { ok: false; reason: string; seatsGone: boolean }> {
  const ui = await uiTexts(payload);
  const invalid = validateInput({ ...input, kind: 'show' }, viewer, ui.signupErrors);
  if (invalid) return { ok: false, reason: invalid };
  const s = await payload.findByID({ collection: 'shows', id: input.showId, depth: 1, disableErrors: true });
  if (s?.bookingMode !== 'internal') return { ok: false, reason: ui.signupErrors.noShow };
  if (ticketPrice(s) > 0) return { ok: false, reason: ui.signupErrors.payShow };
  const maxPerBooking = maxPerBookingOf(s, (await billingSettings(payload)).showDefaults.maxPerBooking);
  const taken = (await seatsTaken(payload, [s.id])).get(s.id) ?? 0;
  const verdict = canBookShow(showFacts(s, taken), input.seats, maxPerBooking, now);
  if (!verdict.ok) return { ok: false, reason: say(ui.signupRules, verdict) };
  const seated = seatingOf(s) ? await chosenSeats(payload, s, input, ui.seating.choose, ui.seating.gone) : null;
  if (seated?.error) return { ok: false, reason: seated.error, seatsGone: seated.error === ui.seating.gone };

  const { applicant, created } = await applicantFor(payload, viewer, input);
  let booking: Application;
  try {
    booking = await payload.create({
      collection: 'applications',
      data: {
        kind: 'show',
        user: applicant.userId,
        show: s.id,
        seats: input.seats,
        name: applicant.name,
        email: applicant.email,
        phone: applicant.phone,
      },
      context: seated ? { seatIds: seated.ids } : undefined,
    });
  } catch (err) {
    if (seatsRefused(err)) return { ok: false, reason: ui.seating.gone, seatsGone: true };
    return { ok: false, reason: errorMessage(err) };
  }

  const info = {
    ...showInfo(s, input.seats),
    seatLines: await seatLines(
      payload,
      s,
      (booking.tickets ?? []).map((t) => t.seat),
    ),
  };
  await sendShowRegistered(
    payload,
    applicant,
    info,
    { created, loggedIn: Boolean(viewer) },
    await ticketImages(payload, booking, s),
    showIcs(booking.id, s, info),
  );
  await sendStaffNew(payload, await applicationSettings(payload), booking.id, APPLICATION_KINDS.show, applicant, info);
  return { ok: true, applicationId: booking.id };
}

/**
 * Tiszteletjegy: staff give someone free tickets (an account is found or made, as on the site). They
 * take seats like any booking, also while sales are paused, and the guest gets them by e-mail.
 */
export async function giveComplimentaryTickets(
  payload: Payload,
  input: ShowBookingInput,
  now = new Date(),
): Promise<Result<{ applicationId: number }>> {
  const invalid = validateInput({ ...input, kind: 'show' }, null, (await uiTexts(payload)).signupErrors);
  if (invalid) return { ok: false, reason: invalid };
  if (!Number.isInteger(input.seats) || input.seats < 1) return { ok: false, reason: 'Legalább egy jegy kell.' };
  const show = await payload.findByID({ collection: 'shows', id: input.showId, depth: 1, disableErrors: true });
  if (show?.bookingMode !== 'internal') return { ok: false, reason: 'Ez az előadás nem a weboldalon foglalható.' };
  if (showStart(show) <= now) return { ok: false, reason: 'Ez az előadás már elkezdődött.' };

  const { applicant, created } = await applicantFor(payload, null, input);
  // (someone who already has tickets may get more: a booking of its own)
  // a seated show: the seats staff chose on the map
  const gone = 'Közben elkelt néhány kiválasztott szék: válassz újakat.';
  const seated = seatingOf(show)
    ? await chosenSeats(payload, show, input, 'Válaszd ki a székeket a rajzon.', gone)
    : null;
  if (seated?.error) return { ok: false, reason: seated.error };

  let booking: Application;
  try {
    booking = await payload.create({
      collection: 'applications',
      data: {
        kind: 'show',
        user: applicant.userId,
        show: show.id,
        seats: input.seats,
        name: applicant.name,
        email: applicant.email,
        phone: applicant.phone,
        complimentary: true,
      },
      context: seated ? { seatIds: seated.ids } : undefined,
    });
  } catch (err) {
    return { ok: false, reason: seatsRefused(err) ? gone : errorMessage(err) };
  }
  const info = {
    ...showInfo(show, input.seats),
    seatLines: await seatLines(
      payload,
      show,
      (booking.tickets ?? []).map((t) => t.seat),
    ),
  };
  await sendShowRegistered(
    payload,
    applicant,
    info,
    { created, loggedIn: false },
    await ticketImages(payload, booking, show),
    showIcs(booking.id, show, info),
    'ticketComplimentary',
  );
  return { ok: true, applicationId: booking.id };
}

/** A booking's kind on the ticket list. */
const bookingState = (booking: Application) =>
  booking.status === 'held'
    ? ('waiting' as const)
    : booking.complimentary
      ? ('complimentary' as const)
      : relId(booking.order)
        ? ('paid' as const)
        : ('free' as const);

/**
 * Előadások → Jegyek (/admin/jegyek/<id>): one show booked on the site with its bookings (the door
 * list), each with its tickets; null for a show booked elsewhere.
 */
export async function showTicketList(payload: Payload, showId: number, now = new Date()) {
  const show = await payload.findByID({ collection: 'shows', id: showId, depth: 1, disableErrors: true });
  if (show?.bookingMode !== 'internal') return null;
  const { docs } = await payload.find({
    collection: 'applications',
    where: {
      and: [{ kind: { equals: 'show' } }, { show: { equals: show.id } }, { status: { in: ['held', 'registered'] } }],
    },
    sort: 'createdAt',
    depth: 0,
    limit: 0,
    pagination: false,
  });
  const bookings = docs.filter((booking) =>
    takesPlace(
      booking.status as NonNullable<typeof booking.status>,
      booking.holdUntil ? new Date(booking.holdUntil) : null,
      now,
    ),
  );
  const tickets = bookings.flatMap((booking) => booking.tickets ?? []);
  const info = showInfo(show);
  // a seated show: the map with who sits where, blocked seats, each ticket's seat in words
  const seating = seatingOf(show);
  const texts = seating ? (await uiTexts(payload)).seating : null;
  const prepared = seating ? prepare(seating.map) : null;
  const seatText = (id: string | null | undefined) => {
    const seat = id && prepared ? prepared.byId.get(id) : undefined;
    return seat && texts ? seatLabel(seat, texts) : undefined;
  };
  return {
    id: show.id,
    title: info.title,
    when: info.when ?? '',
    place: info.place ?? '',
    hidden: Boolean(show.hidden),
    started: showStart(show) <= now,
    price: ticketPrice(show),
    // "3 900–5 900 Ft" (price categories) or "4 500 Ft"
    priceText: formatHufRange(ticketPrices(show)),
    seats: show.booking?.seats ?? 0,
    taken: bookings.reduce((sum, booking) => sum + (booking.seats ?? 1), 0),
    arrived: tickets.filter((ticket) => ticket.usedAt).length,
    bookings: bookings.map((booking) => ({
      id: booking.id,
      name: booking.name,
      email: booking.email,
      phone: booking.phone ?? '',
      seats: booking.seats ?? 1,
      orderId: relId(booking.order) ?? null,
      state: bookingState(booking),
      tickets: (booking.tickets ?? []).map((ticket) => ({
        href: ticketPath(ticket.code),
        used: Boolean(ticket.usedAt),
        seat: ticket.seat ?? undefined,
        seatText: seatText(ticket.seat),
      })),
      /** Paid late, some seats went: tickets still without a seat (the person chooses them). */
      missing: seating ? seatsMissing(booking) : 0,
    })),
    seating:
      seating && texts
        ? {
            map: seating.map,
            texts: { seat: texts.seat, row: texts.row },
            blocked: (show.booking?.blocked ?? []).map((b) => ({ seats: blockedIds(b.seats), note: b.note ?? '' })),
            owners: await seatOwners(payload, show.id),
          }
        : null,
  };
}
