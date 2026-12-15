/**
 * /fizetes/eredmeny?rendeles=<token>: the order as the person sees it, and "Mégse". Paying again is
 * retryPayment (checkout.ts).
 */
import type { Payload } from 'payload';

import { inTransaction } from '@/lib/applications/server';
import { relId } from '@/payload/rel';
import { uiTexts } from '@/payload/ui-texts';
import type { Order } from '@/payload-types';

import { lapsed, lockOrder, orderByToken, type Result, releaseHold } from './orders';
import { accountPrice } from './prices';
import { targetOf } from './target';
import { applyPaymentUpdate } from './updates';

export type OrderView = {
  status: Order['status'];
  /** A show's tickets read differently ("jegyvásárlás", not "jelentkezés"). */
  kind: Order['kind'];
  label: string;
  amountDue: number;
  expiresAt: string | null;
  /** The last payment attempt failed / was cancelled. */
  lastFailed: boolean;
  /** Unpaid and the hold ran out: paying takes the place again if one is free. */
  lapsed: boolean;
  /** The provider is processing a payment (not just waiting for the person): worth waiting for. */
  processing: boolean;
  /** The checkout to sign up again ("Újra jelentkezem"). */
  againPath: string | null;
};

export const latestPayment = async (payload: Payload, o: Order) =>
  (
    await payload.find({
      collection: 'payments',
      where: { order: { equals: o.id } },
      sort: '-createdAt',
      depth: 0,
      limit: 1,
    })
  ).docs[0];

/**
 * The order as the result page shows it. While pending, the provider is asked about its latest
 * payment (the webhook may be slow, or unreachable in local testing) — still the provider's truth.
 */
export async function orderStatus(payload: Payload, token: string, now = new Date()): Promise<OrderView | null> {
  let order = await orderByToken(payload, token);
  if (!order) return null;
  let payment = await latestPayment(payload, order);
  if (order.status === 'pending' && (payment?.status === 'open' || payment?.status === 'pending')) {
    await applyPaymentUpdate(payload, payment.providerPaymentId, 'return', now).catch((err) =>
      payload.logger.error({ err, msg: 'payment status refresh failed' }),
    );
    order = (await orderByToken(payload, token)) ?? order;
    payment = await latestPayment(payload, order);
  }
  const applicationId = relId(order.application);
  const application = applicationId
    ? await payload.findByID({ collection: 'applications', id: applicationId, depth: 0, disableErrors: true })
    : null;
  // a workshop: what "Fizetés" will charge the account now (retryPayment reprices it the same way)
  let priced = await accountPrice(payload, order);
  if (priced === 'seatsGone') {
    // its seats (their prices) can't be told: dropped, the seats are chosen again ("Újra") — unless a
    // payment is still open or processing at the provider (its webhook decides: paid, or failed)
    const inFlight = payment?.status === 'open' || payment?.status === 'pending';
    if (!inFlight) {
      await cancelOrder(payload, order.token);
      order = (await orderByToken(payload, token)) ?? order;
    }
    priced = null;
  }
  return {
    status: order.status,
    kind: order.kind,
    label: priced?.label ?? order.label,
    amountDue: priced?.amount ?? order.amountDue,
    expiresAt: order.expiresAt ?? null,
    lastFailed: Boolean(payment && ['failed', 'expired', 'canceled'].includes(payment.status)),
    lapsed: lapsed(order, now),
    processing: payment?.status === 'pending',
    againPath: application ? (await targetOf(payload, application, now)).againPath : null,
  };
}

/** "Mégse" on the order page: the person lets the place go. */
export async function cancelOrder(payload: Payload, token: string): Promise<Result> {
  const t = (await uiTexts(payload)).checkoutErrors;
  const order = await orderByToken(payload, token);
  if (!order) return { ok: false, reason: t.noOrder };
  const done = await inTransaction(payload, async (req) => {
    const o = await lockOrder(req, order.id);
    if (o.status !== 'pending') return false;
    await releaseHold(req, o, 'Megszakította a fizetést.');
    await payload.update({ collection: 'orders', id: o.id, data: { status: 'canceled' }, req });
    return true;
  });
  return done ? { ok: true } : { ok: false, reason: t.orderClosed };
}

/**
 * Of a person's held show bookings, the ones that may still be paid: within their hold, or with a
 * payment the provider still has open or is processing (asked now — our record of an abandoned
 * payment page stays "open" long after the provider let it go). A booking paid meanwhile drops out
 * (it is no longer held). The rest can't be paid any more: a new order may replace them unasked.
 */
export async function stillPayable(payload: Payload, applicationIds: readonly number[], now = new Date()) {
  const live: number[] = [];
  for (const id of applicationIds) {
    const a = await payload.findByID({ collection: 'applications', id, depth: 0, disableErrors: true });
    if (a?.status !== 'held') continue;
    if (a.holdUntil && new Date(a.holdUntil) > now) {
      live.push(id);
      continue;
    }
    // its own order (two shows bought together: the order of both)
    const orderId = relId(a.order);
    const found = orderId
      ? await payload.findByID({ collection: 'orders', id: orderId, depth: 0, disableErrors: true })
      : null;
    const order = found?.status === 'pending' ? found : undefined;
    let payment = order ? await latestPayment(payload, order) : undefined;
    if (!order || (payment?.status !== 'open' && payment?.status !== 'pending')) continue;
    await applyPaymentUpdate(payload, payment.providerPaymentId, 'return', now).catch((err) =>
      payload.logger.error({ err, msg: 'payment status refresh failed' }),
    );
    payment = await latestPayment(payload, order);
    const after = await payload.findByID({ collection: 'applications', id, depth: 0, disableErrors: true });
    if (after?.status === 'held' && (payment?.status === 'open' || payment?.status === 'pending')) live.push(id);
  }
  return live;
}
