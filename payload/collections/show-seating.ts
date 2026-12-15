/**
 * A seated show's seat map: the venue's, copied onto the show and kept in step until the first seat
 * is taken — from then on frozen, so a later change to the venue can't move anyone. The places are
 * the map's seats less the blocked ones.
 */

import { randomBytes } from 'node:crypto';
import { type PayloadRequest, ValidationError } from 'payload';

import { blockedIds, seatsInUse, seatsOfBookings } from '@/lib/applications/seats';
import { applyCategories, type CategoryColor, type CategoryRule, type SeatMap, seatMapProblems } from '@/lib/seating';
import type { Show } from '@/payload-types';

import { relId } from '../rel';

const fail = (path: string, message: string, req: PayloadRequest): never => {
  throw new ValidationError({ errors: [{ path, message }], req });
};

type Booking = Partial<NonNullable<Show['booking']>>;
type ShowData = { venue?: Show['venue']; booking?: Booking };

export async function freezeSeating(req: PayloadRequest, data: ShowData, originalDoc?: Show) {
  if (!data) return;
  const before = originalDoc?.booking;
  const booking: Booking = { ...before, ...data.booking };
  const inUse = originalDoc?.id ? await seatsInUse(req, originalDoc.id) : new Set<string>();
  // general ↔ seated: only while nobody has booked (general tickets have no seats, seated ones would lose theirs)
  const switching = Boolean(originalDoc?.id) && (before?.seating ?? 'general') !== (booking.seating ?? 'general');
  // bookings held or made (a held one's seats may have lapsed, its payment still on the way)
  const booked = originalDoc?.id
    ? (
        await req.payload.count({
          collection: 'applications',
          where: { and: [{ show: { equals: originalDoc.id } }, { status: { in: ['held', 'registered'] } }] },
          req,
        })
      ).totalDocs > 0
    : false;
  if (switching) {
    if (booked) fail('booking.seating', 'Erre az időpontra már van foglalás: az ültetés módja nem változtatható.', req);
  }

  if (booking.seating !== 'seated') {
    if (before?.seating === 'seated' && inUse.size)
      fail('booking.seating', 'Erre az időpontra már van foglalt szék: nem lehet szabad ülésesre váltani.', req);
    data.booking = { ...booking, seatMap: null, blocked: [] };
    return;
  }

  const venueId = relId(data.venue ?? originalDoc?.venue);
  const venueChanged = Boolean(originalDoc) && venueId !== relId(originalDoc?.venue);
  let map = (before?.seating === 'seated' ? before.seatMap : null) as SeatMap | null;
  // frozen once someone has a seat or a booking (a late payment claims its seats by their ids)
  if ((inUse.size || booked) && map) {
    if (venueChanged) fail('venue', 'Erre az időpontra már van foglalt szék: a helyszín nem cserélhető.', req);
  } else {
    const venue = venueId
      ? await req.payload.findByID({ collection: 'venues', id: venueId, depth: 0, req, disableErrors: true })
      : null;
    const fromVenue = venue?.seatMap as SeatMap | null | undefined;
    if (!fromVenue || seatMapProblems(fromVenue).length)
      fail(
        'booking.seating',
        'A helyszínnek nincs (érvényes) nézőtere: számozott helyekhez előbb azt kell megadni.',
        req,
      );
    // the show's own colors and price categories stay
    map = { ...(fromVenue as SeatMap), theme: map?.theme ?? fromVenue?.theme };
  }
  if (!map) return;

  // the price categories: each seat its area's (again on every save, so a change of the areas or prices takes).
  // A new row gets its id now (Payload would give it one only after this hook): the seats point to it.
  booking.priceCategories = (booking.priceCategories ?? []).map((c) =>
    c.id ? c : { ...c, id: randomBytes(12).toString('hex') },
  );
  const rules: CategoryRule[] = booking.priceCategories.map((c, i) => ({
    id: c.id ?? `kategoria-${i + 1}`,
    name: c.name?.trim() || `${i + 1}.`,
    price: c.price ?? 0,
    color: (c.color as CategoryColor | null | undefined) ?? null,
    areas: (c.areas ?? []).map((a) => ({
      sections: Array.isArray(a.sections) ? a.sections.filter((x): x is string => typeof x === 'string') : [],
      rows: a.rows,
    })),
  }));
  if (rules.length && !(booking.price ?? 0))
    fail('booking.price', 'Árkategóriákhoz kell jegyár (0: ingyenes előadás); ez a kategória nélküli székek ára.', req);
  const categorised = applyCategories(map, rules);
  if (categorised.problems.length) fail('booking.priceCategories', categorised.problems.join(' '), req);
  // a seat someone has (or a held booking may still claim) keeps its category: a late payment's new
  // seats are chosen by it. Categories brought in for the first time are free to cover sold seats
  // (those orders have none). A category re-made under the same name counts as the same.
  const old = before?.seating === 'seated' ? (before.seatMap as unknown as SeatMap | null) : null;
  if (old?.categories?.length && originalDoc?.id) {
    const had = await seatsOfBookings(req, originalDoc.id);
    const nameOf = (m: SeatMap, id?: string) => (id ? m.categories?.find((c) => c.id === id)?.name : undefined);
    const was = new Map(old.seats.map((s) => [s.id, s.category]));
    const same = (s: { id: string; category?: string }) => {
      const prev = was.get(s.id);
      if ((prev ?? '') === (s.category ?? '')) return true;
      const name = nameOf(old, prev);
      return Boolean(name) && name === nameOf(categorised.map, s.category);
    };
    const moved = categorised.map.seats.filter((s) => had.has(s.id) && !same(s));
    if (moved.length)
      fail(
        'booking.priceCategories',
        `Ezek a székek már foglaltak, nem kerülhetnek másik árkategóriába (a kategória ára módosítható): ${moved
          .slice(0, 5)
          .map(
            (s) =>
              `${categorised.map.sections.find((x) => x.id === s.section)?.name ?? s.section}, ${s.row}. sor ${s.seat}`,
          )
          .join(', ')}${moved.length > 5 ? ` és még ${moved.length - 5}` : ''}.`,
        req,
      );
  }
  map = categorised.map;

  const seatIds = new Set(map.seats.map((s) => s.id));
  const blocked = (booking.blocked ?? []).map((b) => ({
    ...b,
    seats: blockedIds(b.seats).filter((id) => seatIds.has(id)),
  }));
  const blockedSeats = new Set(blocked.flatMap((b) => b.seats));
  const sold = [...blockedSeats].filter((id) => inUse.has(id));
  if (sold.length) fail('booking.blocked', `Ezek a székek már foglaltak, nem zárolhatók: ${sold.join(', ')}.`, req);
  data.booking = {
    ...booking,
    seatMap: map as unknown as Booking['seatMap'],
    blocked,
    seats: Math.max(1, seatIds.size - blockedSeats.size),
  };
}
