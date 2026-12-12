/**
 * An order's price (lib/pricing: the coupons, e.g. Morpheus hallgató on Nyitott Műhely, a quantity
 * discount on a show). The checkout prices by the logged-in visitor (what the page shows is
 * charged); the order page (and its e-mailed link) by the account the order belongs to. Paid, an
 * order takes the price its payment was started for.
 */
import type { Payload, PayloadRequest } from 'payload';

import { showState } from '@/lib/applications/rules';
import { seatingOf } from '@/lib/applications/seats';
import { maxPerBookingOf, ownHeldSeats, seatsTaken, showFacts, showInfo, ticketPrice } from '@/lib/applications/shows';
import { type PriceLine, priceOrder, withDiscounts } from '@/lib/pricing/engine';
import type { PriceOffer } from '@/lib/pricing/offer';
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

/** A show's line: its tickets at the ticket price (the order's name says how many). */
const showLine = (s: Show, seats: number): PriceLine => {
  const info = showInfo(s, seats);
  return {
    kind: 'show',
    show: s.id,
    label: `${info.title} — ${info.when} (${seats} jegy)`,
    quantity: seats,
    unitPrice: ticketPrice(s),
  };
};

/** This many tickets for the show, for this person. */
export const showPrice = (payload: Payload, s: Show, seats: number, user: Buyer, now = new Date()) =>
  showsPrice(payload, [{ show: s, seats }], user, now);

/** Tickets for shows bought together (two shows: their pair's coupon), for this person. */
export async function showsPrice(
  payload: Payload,
  shows: readonly { show: Show; seats: number }[],
  user: Buyer,
  now = new Date(),
) {
  const lines = shows.map((x) => showLine(x.show, x.seats));
  const priced = await priceLines(payload, lines, user, now);
  // two shows: both in the order's name ("… (2 jegy) + … (2 jegy) (Két előadás, −10%)")
  const label = lines.length > 1 ? withDiscounts(lines.map((l) => l.label).join(' + '), priced.discounts) : undefined;
  return { priced, order: orderPrice(priced, label) };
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
    const lines = [showLine(s, 1), showLine(o, 1)];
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
  const ticket = (show: Show) => {
    const { quantity: _, ...line } = showLine(show, 1);
    return line;
  };
  const ids = pair ? [s.id, pair.id] : [s.id];
  const coupons = (await activeCoupons(payload)).filter(
    (c) =>
      c.scope.kinds.includes('show') && (c.scope.shows.length === 0 || ids.some((id) => c.scope.shows.includes(id))),
  );
  return {
    line: ticket(s),
    ...(pair ? { pair: ticket(pair) } : {}),
    coupons,
    buyer: buyerOf(user),
    now: now.toISOString(),
  };
}

/** What an unpaid order costs its account now (a workshop, a show); null: it keeps its price. */
export async function accountPrice(payload: Payload, order: Order): Promise<OrderPrice | null> {
  if (order.status !== 'pending' || (order.kind !== 'workshop' && order.kind !== 'show')) return null;
  const all = await orderApplications(payload, order);
  const application = all[0];
  if (order.kind === 'show') {
    // every show of the order (two bought together: the pair's discount again)
    const shows: { show: Show; seats: number }[] = [];
    for (const a of all) {
      const showId = relId(a.show);
      const show = showId
        ? await payload.findByID({ collection: 'shows', id: showId, depth: 1, disableErrors: true })
        : null;
      if (!show || !a.seats) return null;
      shows.push({ show, seats: a.seats });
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
