/**
 * Back on a seated show's checkout with an order not yet paid: the page offers to go on with it
 * (its order page: pay, or give it up) instead of a new choice. Found by the account (logged in) or
 * by the order this browser last started (a cookie, set when the checkout starts the payment).
 */
import 'server-only';

import { cookies } from 'next/headers';
import type { Payload } from 'payload';

import { seatLines, seatsOfApplication } from '@/lib/applications/seats';
import { relId } from '@/payload/rel';
import type { Show, User } from '@/payload-types';

import { stillPayable } from './order-page';
import { orderByToken } from './orders';

const COOKIE = 'jegyrendeles';

/** Remember the order this browser started (a day; only to offer it again). */
export async function rememberOrder(token: string) {
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 24 * 3600 });
}

/** The booking of the unpaid order this browser started (from the cookie), if any. */
export async function rememberedApplication(payload: Payload): Promise<number | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  const o = token ? await orderByToken(payload, token) : null;
  return o?.status === 'pending' ? (relId(o.application) ?? null) : null;
}

export type Unfinished = { token: string; seats: number; lines: string[]; seatIds: string[] };

/** The person's unpaid order for this show (held, also lapsed), if any. */
export async function unfinishedOrder(payload: Payload, show: Show, viewer: User | null): Promise<Unfinished | null> {
  const where = viewer
    ? { user: { equals: viewer.id } }
    : await (async () => {
        const id = await rememberedApplication(payload);
        return id ? { id: { equals: id } } : null;
      })();
  if (!where) return null;
  const { docs } = await payload.find({
    collection: 'applications',
    where: {
      and: [where, { kind: { equals: 'show' } }, { show: { equals: show.id } }, { status: { equals: 'held' } }],
    },
    sort: '-createdAt',
    depth: 1,
    limit: 1,
    overrideAccess: true,
  });
  const a = docs[0];
  const order = a && typeof a.order === 'object' ? a.order : null;
  if (!a || order?.status !== 'pending' || !order.token) return null;
  // can't be paid any more (hold gone, no payment open at the provider): not offered — a new order replaces it
  if (!(await stillPayable(payload, [a.id])).length) return null;
  const seatIds = (await seatsOfApplication(payload, a.id)).map((r) => r.seat);
  return {
    token: order.token,
    seats: a.seats ?? 1,
    seatIds,
    lines: (await seatLines(payload, show, seatIds)) ?? [],
  };
}
