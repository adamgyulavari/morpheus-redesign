/**
 * An order's price (lib/pricing: the coupons, e.g. Morpheus hallgató on Nyitott Műhely, a quantity
 * discount on a show). The checkout prices by the logged-in visitor (what the page shows is
 * charged); the order page (and its e-mailed link) by the account the order belongs to. Paid, an
 * order takes the price its payment was started for.
 */
import type { Payload, PayloadRequest } from 'payload';

import { showState } from '@/lib/applications/rules';
import { seatingOf, seatsOfApplication } from '@/lib/applications/seats';
import { maxPerBookingOf, ownHeldSeats, seatsTaken, showFacts, showInfo, ticketPrice } from '@/lib/applications/shows';
import { type PriceLine, priceOrder, withDiscounts } from '@/lib/pricing/engine';
import { type OfferCategory, type PriceOffer, ticketLines } from '@/lib/pricing/offer';
import { activeCoupons, buyerOf, type OrderPrice, orderPrice, priceLines, samePrice } from '@/lib/pricing/server';
import { whenText } from '@/lib/rooms/format';
import { relId } from '@/payload/rel';
import type { Order, Payment, Session, Show, User } from '@/payload-types';

import { orderApplications } from './orders';
import { billingSettings } from './settings';

type Buyer = Pick<User, 'id' | 'roles'> | null | undefined;

/** The workshop date's price for this person (the list price, the discounts, what is paid). */
export async function workshopPrice(
  payload: Payload,
  session: Session,
  user: Buyer,
  now = new Date(),
  req?: PayloadRequest,
) {
  const label = `${session.displayTitle ?? 'Nyitott Műhely'} — ${whenText(session.start, session.end, 'long')}`;
  const priced = await priceLines(
    payload,
    [{ kind: 'workshop', label, quantity: 1, unitPrice: session.workshop?.price ?? 0 }],
    user,
    now,
    req,
  );
  return { priced, order: orderPrice(priced) };
}

/** A show's ticket, its count not yet in the label: "Az ördög — 2027. 02. 06. 18:00" at its own price. */
const showTicket = (s: Show): Omit<PriceLine, 'quantity'> => {
  const info = showInfo(s);
  return { kind: 'show', show: s.id, label: `${info.title} — ${info.when}`, unitPrice: ticketPrice(s) };
};

/** A seated show's price categories (none: one price for every seat). */
export const offerCategories = (s: Show): OfferCategory[] =>
  (seatingOf(s)?.map.categories ?? []).map((c) => ({ id: c.id, name: c.name, unitPrice: c.price ?? ticketPrice(s) }));

/** A booking's lines: its tickets at the show's price, or (seats in price categories) a line per category. */
function showLines(s: Show, seats: number, seatIds?: readonly string[]): PriceLine[] {
  const seating = seatingOf(s);
  const categories = offerCategories(s);
  if (!seating || !categories.length || seatIds?.length !== seats) return ticketLines(showTicket(s), seats);
  const categoryOf = new Map(seating.map.seats.map((x) => [x.id, x.category]));
  return ticketLines(
    showTicket(s),
    seatIds.map((id) => categoryOf.get(id)),
    categories,
  );
}

export type ShowTickets = { show: Show; seats: number; seatIds?: readonly string[] };

/** Tickets for shows bought together (two shows: their pair's coupon), for this person. */
export async function showsPrice(payload: Payload, shows: readonly ShowTickets[], user: Buyer, now = new Date()) {
  const lines = shows.flatMap((x) => showLines(x.show, x.seats, x.seatIds));
  const priced = await priceLines(payload, lines, user, now);
  // the order's name: each show once, with its count ("… (2 jegy) + … (2 jegy) (Két előadás, −10%)")
  const names = shows.map((x) => `${showTicket(x.show).label} (${x.seats} jegy)`);
  return { priced, order: orderPrice(priced, withDiscounts(names.join(' + '), priced.discounts)) };
}

/**
 * The show bought together with this one ("Mindkét előadásra kérek jegyet"): another show of a
 * coupon for at least two of its shows that applies to the two now, for this person. Both are sold
 * here, paid, without a seat map, and the other still has tickets; the earliest such one.
 */
export async function showPair(
  payload: Payload,
  s: Show,
  user: Buyer,
  now = new Date(),
  /** `only`: this show or none (the one the page offered); `email`: the person's own holds count as free. */
  opts: { only?: number; email?: string } = {},
): Promise<{ show: Show; left: number; taken: number; limit: number; percent: number } | null> {
  if (s.bookingMode !== 'internal' || ticketPrice(s) === 0 || seatingOf(s)) return null;
  const coupons = (await activeCoupons(payload)).filter(
    (c) =>
      c.scope.kinds.includes('show') &&
      c.scope.shows.includes(s.id) &&
      c.conditions.some((k) => k.type === 'minItems' && k.count >= 2),
  );
  const ids = [...new Set(coupons.flatMap((c) => c.scope.shows))].filter(
    (id) => id !== s.id && (opts.only === undefined || id === opts.only),
  );
  if (!ids.length) return null;
  const { docs } = await payload.find({
    collection: 'shows',
    where: { id: { in: ids } },
    sort: 'date',
    depth: 1,
    limit: ids.length,
    pagination: false,
  });
  const taken = await seatsTaken(
    payload,
    docs.map((d) => d.id),
  );
  const fallback = (await billingSettings(payload)).showDefaults.maxPerBooking;
  for (const o of docs) {
    if (o.bookingMode !== 'internal' || ticketPrice(o) === 0 || seatingOf(o)) continue;
    const own = opts.email ? await ownHeldSeats(payload, o.id, opts.email) : 0;
    const takenThere = (taken.get(o.id) ?? 0) - own;
    const state = showState(showFacts(o, takenThere), now);
    if (state.state !== 'open') continue;
    // the coupon applies to the two together (its dates, its other conditions, this person)
    const lines = [...showLines(s, 1), ...showLines(o, 1)];
    const applying = coupons.filter((c) => c.scope.shows.includes(o.id));
    const priced = priceOrder({ lines, coupons: applying, buyer: buyerOf(user), now });
    const percent = priced.discounts.reduce((sum, d) => sum + d.percent, 0);
    if (percent > 0)
      return { show: o, left: state.left, taken: takenThere, limit: maxPerBookingOf(o, fallback), percent };
  }
  return null;
}

/**
 * For the checkout page: the show's ticket (and the other show's, bought together) and the coupons
 * that may touch them (it prices any count).
 */
export async function showOffer(
  payload: Payload,
  s: Show,
  user: Buyer,
  now = new Date(),
  pair?: Show,
): Promise<PriceOffer> {
  const ids = pair ? [s.id, pair.id] : [s.id];
  const coupons = (await activeCoupons(payload)).filter(
    (c) =>
      c.scope.kinds.includes('show') && (c.scope.shows.length === 0 || ids.some((id) => c.scope.shows.includes(id))),
  );
  return {
    line: showTicket(s),
    ...(pair ? { pair: showTicket(pair) } : {}),
    ...(offerCategories(s).length ? { categories: offerCategories(s) } : {}),
    coupons,
    buyer: buyerOf(user),
    now: now.toISOString(),
  };
}

/**
 * What an unpaid order costs its account now (a workshop, a show); null: it keeps its price.
 * `seatsGone`: a seated show's seats (their price categories) can't be told any more — the order
 * is to be dropped and the seats chosen again.
 */
export async function accountPrice(payload: Payload, order: Order): Promise<OrderPrice | null | 'seatsGone'> {
  if (order.status !== 'pending' || (order.kind !== 'workshop' && order.kind !== 'show')) return null;
  const all = await orderApplications(payload, order);
  const application = all[0];
  if (order.kind === 'show') {
    // every show of the order (two bought together: the pair's discount again)
    const shows: ShowTickets[] = [];
    for (const a of all) {
      const showId = relId(a.show);
      const show = showId
        ? await payload.findByID({ collection: 'shows', id: showId, depth: 1, disableErrors: true })
        : null;
      if (!show || !a.seats) return null;
      // seated: its seats (their price categories), the ones it holds or held
      const rows = seatingOf(show) ? await seatsOfApplication(payload, a.id) : [];
      const active = rows.filter((r) => r.active);
      const seatIds = (active.length === a.seats ? active : rows.slice(0, a.seats)).map((r) => r.seat);
      if (offerCategories(show).length && seatIds.length !== a.seats) return 'seatsGone';
      shows.push({ show, seats: a.seats, seatIds });
    }
    if (!shows.length) return null;
    const owner = await payload.findByID({
      collection: 'users',
      id: relId(order.user) ?? 0,
      depth: 0,
      disableErrors: true,
    });
    return (await showsPrice(payload, shows, owner)).order;
  }
  const sessionId = relId(application?.session);
  const session = sessionId
    ? await payload.findByID({ collection: 'sessions', id: sessionId, depth: 0, disableErrors: true })
    : null;
  if (!session) return null;
  const user = await payload.findByID({
    collection: 'users',
    id: relId(order.user) ?? 0,
    depth: 0,
    disableErrors: true,
  });
  return (await workshopPrice(payload, session, user)).order;
}

/** An unpaid order takes a new price (nothing was paid yet). */
export async function repriced(
  payload: Payload,
  order: Order,
  now: OrderPrice & { plan?: Order['plan'] },
  req?: PayloadRequest,
): Promise<Order> {
  if (samePrice(order, now)) return order;
  return payload.update({
    collection: 'orders',
    id: order.id,
    data: {
      label: now.label,
      price: now.amount,
      amountDue: now.amount,
      items: now.items,
      discounts: now.discounts,
      ...(now.plan ? { plan: now.plan } : {}),
    },
    req,
  });
}

/** What a payment is started for: the order's price then (it may change before the payment is paid). */
export const pricingOf = (order: Order): OrderPrice => ({
  label: order.label,
  amount: order.amountDue,
  items: order.items ?? [],
  discounts: order.discounts ?? [],
});

/**
 * A payment went through: the order takes the price that payment was started for (the account's
 * price may have changed meanwhile, e.g. logged in as a student), so the invoice matches it.
 */
export async function atPaidPrice(req: PayloadRequest, order: Order, payment: Payment): Promise<Order> {
  const p = payment.pricing as OrderPrice | null | undefined;
  if (p && typeof p.amount === 'number' && p.amount === payment.amount) return repriced(req.payload, order, p, req);
  // started before the prices were kept with the payment: at least the amount is what was paid
  if (order.amountDue === payment.amount) return order;
  return req.payload.update({
    collection: 'orders',
    id: order.id,
    data: { price: payment.amount, amountDue: payment.amount },
    req,
  });
}
