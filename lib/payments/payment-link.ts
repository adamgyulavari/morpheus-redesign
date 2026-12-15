/**
 * The `paymentLink` job (payload.config.ts): a few minutes after an order is placed, the order
 * page's link by e-mail — a backup, to pay later if the payment page was closed. Paid (or given
 * up, or its payment still being processed) by then: nothing is sent.
 */
import type { Payload } from 'payload';

import { pricedAt, type TargetInfo } from '@/lib/applications/notify';
import { seatLines, seatsOfApplication } from '@/lib/applications/seats';
import { applicantOf } from '@/lib/applications/server';
import { relId } from '@/payload/rel';

import { sendPaymentLink } from './notify';
import { boughtPrices, FOLLOW_UP_QUEUE, lapsed, orderApplications, resultUrl } from './orders';
import { targetOf, together } from './target';

/** How long after the order the link is sent (a payment finished within it needs none). */
export const PAYMENT_LINK_DELAY_MS = 5 * 60_000;

/** Queued when the order is placed. */
export async function queuePaymentLink(payload: Payload, orderId: number, now = new Date()) {
  await payload.jobs.queue({
    task: 'paymentLink',
    input: { orderId },
    queue: FOLLOW_UP_QUEUE,
    waitUntil: new Date(now.getTime() + PAYMENT_LINK_DELAY_MS),
  });
}

export async function sendPaymentLinkLater(payload: Payload, orderId: number, now = new Date()) {
  const order = await payload.findByID({ collection: 'orders', id: orderId, depth: 1, disableErrors: true });
  if (order?.status !== 'pending' || lapsed(order, now) || !order.expiresAt) return 'skipped';
  // paid at the provider, its answer not here yet: no "pay" e-mail
  const { docs } = await payload.find({
    collection: 'payments',
    where: { order: { equals: order.id } },
    sort: '-createdAt',
    depth: 0,
    limit: 1,
  });
  if (docs[0]?.status === 'pending' || docs[0]?.status === 'paid') return 'skipped';
  const all = await orderApplications(payload, order);
  const first = all[0];
  if (!first || all.some((a) => a.status !== 'held')) return 'skipped';
  const infos: TargetInfo[] = [];
  for (const a of all) {
    const { info } = await targetOf(payload, a, now);
    if (a.kind === 'show') {
      // a seated show: its seats, as the checkout claimed them
      const show = await payload.findByID({
        collection: 'shows',
        id: relId(a.show) ?? 0,
        depth: 1,
        disableErrors: true,
      });
      const seats = show ? (await seatsOfApplication(payload, a.id)).map((r) => r.seat) : [];
      infos.push({
        ...info,
        // seats in price categories: what these cost, not the show's range
        price: boughtPrices(order, relId(a.show)) ?? info.price,
        seatLines: show ? await seatLines(payload, show, seats) : undefined,
      });
    } else if (a.kind === 'workshop') {
      // a lower price (a student's): the full one crossed out
      const list = (order.items ?? []).reduce((sum, i) => sum + (i.unitPrice ?? 0) * (i.quantity ?? 1), 0);
      infos.push(pricedAt(info, order.amountDue, list));
    } else infos.push(info);
  }
  const user = typeof order.user === 'object' ? order.user : null;
  await sendPaymentLink(payload, applicantOf(first, user?.firstName), together(infos), {
    amount: order.amountDue,
    holdUntil: order.expiresAt,
    href: resultUrl(order.token),
  });
  return 'sent';
}
