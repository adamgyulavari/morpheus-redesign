/**
 * lib/pricing with the database: the coupons in effect, the buyer, and an order's price as the
 * orders store it (label, price, lines, discounts).
 */
import type { Payload, PayloadRequest } from 'payload';

import { relId } from '@/payload/rel';
import type { Coupon, Order, User } from '@/payload-types';

import { type Buyer, type CouponRule, type Priced, type PriceLine, priceOrder, withDiscounts } from './engine';

/** A coupon as the engine reads it; null: it can't apply (a code coupon without its code). */
export function couponRule(c: Coupon): CouponRule | null {
  const code = c.trigger === 'code' ? c.code?.trim() : null;
  if (c.trigger === 'code' && !code) return null;
  return {
    id: c.id,
    label: c.label,
    value: { type: c.value.type, amount: c.value.amount },
    scope: { kinds: c.scope.kinds, shows: (c.scope.shows ?? []).flatMap((s) => relId(s) ?? []) },
    conditions: (c.conditions ?? []).map((b) =>
      b.blockType === 'role' ? { type: 'role', role: b.role } : { type: b.blockType, count: b.count },
    ),
    code,
    owner: relId(c.owner) ?? null,
    validFrom: c.validFrom,
    validUntil: c.validUntil,
  };
}

/** The coupons switched on (their dates, owner and code the engine checks). */
export async function activeCoupons(payload: Payload, req?: PayloadRequest): Promise<CouponRule[]> {
  const { docs } = await payload.find({
    collection: 'coupons',
    where: { active: { equals: true } },
    depth: 0,
    limit: 500,
    pagination: false,
    overrideAccess: true,
    req,
  });
  return docs.flatMap((c) => couponRule(c) ?? []);
}

export const buyerOf = (user: Pick<User, 'id' | 'roles'> | null | undefined): Buyer => ({
  userId: user?.id ?? null,
  roles: user?.roles ?? [],
});

export async function priceLines(
  payload: Payload,
  lines: PriceLine[],
  user: Pick<User, 'id' | 'roles'> | null | undefined,
  now = new Date(),
  req?: PayloadRequest,
): Promise<Priced> {
  return priceOrder({ lines, coupons: await activeCoupons(payload, req), buyer: buyerOf(user), now });
}

/** An order's price as stored: its name (the discounts in it), what is paid, its lines and discounts. */
export type OrderPrice = {
  label: string;
  amount: number;
  items: NonNullable<Order['items']>;
  discounts: NonNullable<Order['discounts']>;
};

export function orderPrice(priced: Priced, label?: string): OrderPrice {
  const only = priced.lines.length === 1 ? priced.lines[0] : null;
  return {
    label: label ?? (only ? withDiscounts(only.label, only.discounts) : priced.lines.map((l) => l.label).join(', ')),
    amount: priced.total,
    items: priced.lines.map((l) => ({
      label: l.label,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      total: l.total,
      ...(l.show != null ? { show: l.show } : {}),
      ...(l.category ? { category: l.category } : {}),
    })),
    discounts: priced.discounts.map((d) => ({
      coupon: d.coupon,
      label: d.label,
      percent: d.percent,
      amount: d.amount,
    })),
  };
}

/** A price no coupon touches (a kezdő instalment): one line, as it is. */
export const plainPrice = (label: string, amount: number, quantity = 1): OrderPrice => ({
  label,
  amount,
  items: [{ label, quantity, unitPrice: quantity > 0 ? amount / quantity : amount, total: amount }],
  discounts: [],
});

/** The same price (nothing to write)? */
export const samePrice = (order: Pick<Order, 'label' | 'amountDue' | 'discounts' | 'items'>, p: OrderPrice) =>
  order.amountDue === p.amount &&
  order.label === p.label &&
  // the lines too (seats in price categories: the same total from another mix)
  JSON.stringify((order.items ?? []).map((i) => [i.quantity, i.unitPrice, i.category ?? null])) ===
    JSON.stringify(p.items.map((i) => [i.quantity, i.unitPrice, i.category ?? null])) &&
  JSON.stringify((order.discounts ?? []).map((d) => [relId(d.coupon), d.amount])) ===
    JSON.stringify(p.discounts.map((d) => [relId(d.coupon), d.amount]));
