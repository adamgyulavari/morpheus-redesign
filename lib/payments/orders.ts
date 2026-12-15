/**
 * The order's building blocks the checkout, the provider's answers and the order page share: its
 * row lock, paid / let go, when it lapsed, finding it by its token, the follow-up job.
 * Amounts are whole forints. Times UTC.
 */
import { sql } from '@payloadcms/db-postgres';
import type { Payload, PayloadRequest } from 'payload';

import { showInfo } from '@/lib/applications/shows';
import { formatHuf } from '@/lib/format';
import { dbOf } from '@/payload/db';
import { siteUrl } from '@/payload/email';
import { relId } from '@/payload/rel';
import type { Application, Order } from '@/payload-types';

/**
 * What a show's tickets of the order cost, its seats in price categories: "2 × 5 900 Ft, 1 × 4 900 Ft"
 * (the order's lines for the show, at list price). Undefined: one price (the show's "… / jegy" says it).
 */
export function boughtPrices(order: Pick<Order, 'items'>, showId: number | null | undefined): string | undefined {
  const lines = (order.items ?? []).filter((i) => i.show != null && i.show === showId);
  if (!lines.some((i) => i.category)) return undefined;
  return lines.map((i) => `${i.quantity ?? 1} × ${formatHuf(i.unitPrice ?? 0)}`).join(', ');
}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; reason: string };

/** The order page's address: by the order's token, never its id. */
export const resultUrl = (token: string) => siteUrl(`/fizetes/eredmeny?rendeles=${encodeURIComponent(token)}`);

/** The order, locked for the rest of the transaction (one change at a time). */
export async function lockOrder(req: PayloadRequest, id: number): Promise<Order> {
  const db = await dbOf(req.payload, req);
  await db.execute(sql`SELECT id FROM orders WHERE id = ${id} FOR UPDATE`);
  return req.payload.findByID({ collection: 'orders', id, depth: 0, req });
}

/**
 * The order's applications: one, or several bought together (two shows), each pointing at the
 * order. `order.application` is the first (orders from before have only that).
 */
export async function orderApplications(
  payload: Payload,
  order: Pick<Order, 'id' | 'application'>,
  req?: PayloadRequest,
): Promise<Application[]> {
  const { docs } = await payload.find({
    collection: 'applications',
    where: { order: { equals: order.id } },
    sort: 'id',
    depth: 0,
    limit: 20,
    pagination: false,
    overrideAccess: true,
    req,
  });
  const first = relId(order.application);
  if (!first || docs.some((a) => a.id === first)) return docs;
  const a = await payload.findByID({ collection: 'applications', id: first, depth: 0, disableErrors: true, req });
  return a ? [a, ...docs] : docs;
}

/**
 * Shows' rows locked (FOR UPDATE) in ascending id order, before their bookings are counted: two
 * shows bought together lock both the same way, whichever page the buyer came from.
 */
export async function lockShows(req: PayloadRequest, ids: readonly (number | null | undefined)[]) {
  const sorted = [...new Set(ids.filter((id): id is number => typeof id === 'number'))].sort((a, b) => a - b);
  if (sorted.length < 2) return;
  const db = await dbOf(req.payload, req);
  for (const id of sorted) await db.execute(sql`SELECT id FROM shows WHERE id = ${id} FOR UPDATE`);
}

/** Order paid, its applications registered (their hold ends). Inside the order's lock. */
export async function confirmOrder(req: PayloadRequest, order: Order) {
  for (const a of await orderApplications(req.payload, order, req))
    await req.payload.update({
      collection: 'applications',
      id: a.id,
      data: { status: 'registered', holdUntil: null, cancelReason: null, cancelledAt: null },
      req,
    });
  await req.payload.update({
    collection: 'orders',
    id: order.id,
    data: { status: 'paid', paidAt: new Date().toISOString() },
    req,
  });
}

/** The order's held applications let their places go. */
export async function releaseHold(req: PayloadRequest, order: Order, reason: string) {
  for (const a of await orderApplications(req.payload, order, req))
    if (a.status === 'held')
      await req.payload.update({
        collection: 'applications',
        id: a.id,
        data: { status: 'cancelled', cancelReason: reason, holdUntil: null },
        req,
      });
}

/** An unpaid order whose hold ran out (by its date — nothing marks it). */
export const lapsed = (order: Pick<Order, 'status' | 'expiresAt'>, now: Date) =>
  order.status === 'pending' && Boolean(order.expiresAt) && new Date(order.expiresAt as string) <= now;

export async function orderByToken(payload: Payload, token: string): Promise<Order | null> {
  if (!token || token.length < 20) return null;
  const { docs } = await payload.find({
    collection: 'orders',
    where: { token: { equals: token } },
    depth: 0,
    limit: 1,
  });
  return docs[0] ?? null;
}

export const FOLLOW_UP_QUEUE = 'payments';

/** After paying: the `orderPaid` job (after-paid.ts). */
export async function queueFollowUps(payload: Payload, orderId: number) {
  await payload.jobs.queue({ task: 'orderPaid', input: { orderId }, queue: FOLLOW_UP_QUEUE });
}

/** Orders' other shows (bought together), by title: changing them gives those up too. */
export async function otherShowsOf(
  payload: Payload,
  orders: Pick<Order, 'id' | 'application'>[],
  exclude: number[],
): Promise<string | undefined> {
  const titles: string[] = [];
  for (const o of orders)
    for (const a of await orderApplications(payload, o)) {
      if (exclude.includes(relId(a.show) ?? 0)) continue;
      const s = await payload.findByID({ collection: 'shows', id: relId(a.show) ?? 0, depth: 1, disableErrors: true });
      if (s) titles.push(showInfo(s).title);
    }
  return titles.length ? titles.join(', ') : undefined;
}
