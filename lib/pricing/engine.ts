/**
 * Prices an order from its lines and the discounts (coupons) that apply. No database: the coupons
 * are loaded by lib/pricing/server.ts, so every rule here is unit-tested.
 *
 * A coupon = scope (which lines it discounts) + conditions (when) + value (how much) + limits
 * (dates, code, owner). Its percent is taken off each line it covers; on one line the percents of
 * several coupons add up (capped at 100%). Whole forints, per line.
 */
import type { Order } from '@/payload-types';

export type OrderKind = Order['kind'];

export type PriceLine = {
  kind: OrderKind;
  /** A show's line: which show (a coupon may be for some shows only). */
  show?: number | null;
  /** A seated show's price category (its seats cost its price). */
  category?: string;
  label: string;
  quantity: number;
  /** The list price of one. */
  unitPrice: number;
};

export type Condition =
  /** The buyer has this role (e.g. a Morpheus student). */
  | { type: 'role'; role: string }
  /** At least this many different items of the scope in the order (e.g. two shows together). */
  | { type: 'minItems'; count: number }
  /** At least this many of one item (e.g. 10 tickets for a show, in any price category): only its lines are discounted. */
  | { type: 'minQuantity'; count: number };

export type CouponRule = {
  id: number;
  /** What the buyer sees, e.g. "Morpheus hallgató". */
  label: string;
  value: { type: 'percent'; amount: number };
  scope: { kinds: OrderKind[]; shows: number[] };
  conditions: Condition[];
  /** Applies only when this code was given. */
  code?: string | null;
  /** Applies only to this account. */
  owner?: number | null;
  validFrom?: string | null;
  validUntil?: string | null;
};

export type Buyer = { userId: number | null; roles: readonly string[] };

export type LineDiscount = { coupon: number; label: string; percent: number; amount: number };

export type PricedLine = PriceLine & {
  /** unitPrice × quantity */
  gross: number;
  /** what is paid for the line */
  total: number;
  discounts: LineDiscount[];
};

export type Priced = {
  lines: PricedLine[];
  /** Per coupon, over all its lines. */
  discounts: LineDiscount[];
  /** Before the discounts. */
  list: number;
  /** To pay. */
  total: number;
};

const clampPercent = (n: number) => Math.min(100, Math.max(0, n));

/** The coupon may be used now, by this buyer, with these codes (not yet: which lines). */
function usable(c: CouponRule, buyer: Buyer, now: Date, codes: readonly string[]): boolean {
  if (c.validFrom && new Date(c.validFrom) > now) return false;
  if (c.validUntil && new Date(c.validUntil) < now) return false;
  if (c.owner != null && c.owner !== buyer.userId) return false;
  if (c.code && !codes.some((code) => code.trim().toUpperCase() === c.code?.trim().toUpperCase())) return false;
  return clampPercent(c.value.amount) > 0;
}

const inScope = (c: CouponRule, l: PriceLine) =>
  c.scope.kinds.includes(l.kind) && (c.scope.shows.length === 0 || (l.show != null && c.scope.shows.includes(l.show)));

/** An item's identity for minItems: a show, or the line itself. */
const itemOf = (l: PriceLine, i: number) => (l.show != null ? `show:${l.show}` : `line:${i}`);

/** The lines (by index) the coupon discounts: its scope, narrowed by its conditions. */
export function coveredLines(c: CouponRule, lines: readonly PriceLine[], buyer: Buyer): number[] {
  let covered = lines.flatMap((line, i) => (inScope(c, line) ? [{ line, i }] : []));
  for (const cond of c.conditions) {
    if (cond.type === 'role') {
      if (!buyer.roles.includes(cond.role)) return [];
    } else if (cond.type === 'minQuantity') {
      // a show's tickets together, whatever their categories
      const of = new Map<string, number>();
      for (const { line, i } of covered) of.set(itemOf(line, i), (of.get(itemOf(line, i)) ?? 0) + line.quantity);
      covered = covered.filter(({ line, i }) => (of.get(itemOf(line, i)) ?? 0) >= cond.count);
    } else if (cond.type === 'minItems') {
      if (new Set(covered.map(({ line, i }) => itemOf(line, i))).size < cond.count) return [];
    }
  }
  return covered.map(({ i }) => i);
}

export function priceOrder({
  lines,
  coupons,
  buyer,
  now,
  codes = [],
}: {
  lines: readonly PriceLine[];
  coupons: readonly CouponRule[];
  buyer: Buyer;
  now: Date;
  codes?: readonly string[];
}): Priced {
  const usableNow = coupons.filter((c) => usable(c, buyer, now, codes));
  const covers = usableNow.map((c) => new Set(coveredLines(c, lines, buyer)));

  const priced = lines.map((l, i): PricedLine => {
    const gross = Math.max(0, Math.round(l.unitPrice)) * Math.max(0, Math.round(l.quantity));
    const applied = usableNow.filter((_, k) => covers[k]?.has(i));
    const percent = clampPercent(applied.reduce((sum, c) => sum + clampPercent(c.value.amount), 0));
    const total = Math.round((gross * (100 - percent)) / 100);
    // the line's discount split between its coupons; the rounding goes to the last one
    let left = gross - total;
    const discounts = applied.map((c, k): LineDiscount => {
      const p = clampPercent(c.value.amount);
      const amount = k === applied.length - 1 ? left : Math.min(left, Math.round((gross * p) / 100));
      left -= amount;
      return { coupon: c.id, label: c.label, percent: p, amount };
    });
    return { ...l, gross, total, discounts: discounts.filter((d) => d.amount > 0) };
  });

  const byCoupon = new Map<number, LineDiscount>();
  for (const d of priced.flatMap((l) => l.discounts)) {
    const seen = byCoupon.get(d.coupon);
    byCoupon.set(d.coupon, seen ? { ...seen, amount: seen.amount + d.amount } : { ...d });
  }
  return {
    lines: priced,
    discounts: [...byCoupon.values()],
    list: priced.reduce((s, l) => s + l.gross, 0),
    total: priced.reduce((s, l) => s + l.total, 0),
  };
}

/** A line's name with its discounts, e.g. "Nyitott Műhely — … (Morpheus hallgató, −50%)". */
export const withDiscounts = (label: string, discounts: readonly Pick<LineDiscount, 'label' | 'percent'>[]) =>
  discounts.length ? `${label} (${discounts.map((d) => `${d.label}, −${d.percent}%`).join('; ')})` : label;
