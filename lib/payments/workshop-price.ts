/**
 * A Nyitott Műhely order's price (lib/pricing: e.g. the Morpheus hallgató coupon). /fizetes prices
 * by the logged-in visitor (what the page shows is charged); the order page (and its e-mailed link)
 * by the account the order belongs to. Paid, an order takes the price its payment was started for.
 */
import type { Payload, PayloadRequest } from 'payload';

import { type OrderPrice, orderPrice, priceLines, samePrice } from '@/lib/pricing/server';
import { whenText } from '@/lib/rooms/format';
import { relId } from '@/payload/rel';
import type { Order, Payment, Session, User } from '@/payload-types';

/** The workshop date's price for this person (the list price, the discounts, what is paid). */
export async function workshopPrice(
  payload: Payload,
  session: Session,
  user: Pick<User, 'id' | 'roles'> | null | undefined,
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

/** What an unpaid workshop order costs its account now; null: not one (it keeps its price). */
export async function accountPrice(payload: Payload, order: Order): Promise<OrderPrice | null> {
  if (order.status !== 'pending' || order.kind !== 'workshop') return null;
  const applicationId = relId(order.application);
  const application = applicationId
    ? await payload.findByID({ collection: 'applications', id: applicationId, depth: 0, disableErrors: true })
    : null;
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
