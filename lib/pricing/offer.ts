/**
 * A price the checkout page works out itself as the buyer changes the number of tickets (or the
 * seats): one line without its quantity, and the coupons that may touch it (the server prices the
 * order again). No server code: the checkout's client components import it.
 */
import { type Buyer, type CouponRule, type Priced, type PriceLine, priceOrder } from './engine';

/** A seated show's price category: its seats' price. */
export type OfferCategory = { id: string; name: string; unitPrice: number };

export type PriceOffer = {
  /** One ticket (its label without the count: "Az ördög — 2027. 02. 06. 18:00"). */
  line: Omit<PriceLine, 'quantity'>;
  /** The other show, when both may be bought together (as many tickets for it). */
  pair?: Omit<PriceLine, 'quantity'>;
  /** A seated show's categories: a seat in one costs its price instead of `line`'s. */
  categories?: OfferCategory[];
  coupons: CouponRule[];
  buyer: Buyer;
  /** When the page was made (a coupon's dates are checked against it). */
  now: string;
};

/** The tickets: a count, or the category of each chosen seat (none: the show's own price). */
export type Tickets = number | readonly (string | null | undefined)[];

const count = (n: number) => `${n} jegy`;

/**
 * A show's lines: its tickets at one price ("… (3 jegy)"), or, seats in price categories, a line
 * per category ("… (2 jegy, A kategória)"), the dearest first.
 */
export function ticketLines(
  line: Omit<PriceLine, 'quantity'>,
  tickets: Tickets,
  categories: readonly OfferCategory[] = [],
): PriceLine[] {
  if (typeof tickets === 'number') return [{ ...line, label: `${line.label} (${count(tickets)})`, quantity: tickets }];
  const byId = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map<string, { category?: OfferCategory; quantity: number }>();
  for (const id of tickets) {
    const category = id ? byId.get(id) : undefined;
    const key = category?.id ?? '';
    groups.set(key, { category, quantity: (groups.get(key)?.quantity ?? 0) + 1 });
  }
  const lines = [...groups.values()].map(
    ({ category, quantity }): PriceLine => ({
      ...line,
      label: `${line.label} (${count(quantity)}${category ? `, ${category.name}` : ''})`,
      quantity,
      unitPrice: category?.unitPrice ?? line.unitPrice,
      ...(category ? { category: category.id } : {}),
    }),
  );
  if (lines.length === 1 && !lines[0]?.category)
    return [{ ...line, label: `${line.label} (${count(tickets.length)})`, quantity: tickets.length }];
  // the dearest first; at one price, by category (the same order whichever seat came first)
  return lines.sort((a, b) => b.unitPrice - a.unitPrice || (a.category ?? '').localeCompare(b.category ?? ''));
}

/** `tickets` for the show; `both`: as many for the other show too. */
export const priceFor = (offer: PriceOffer, tickets: Tickets, both = false): Priced => {
  const n = typeof tickets === 'number' ? tickets : tickets.length;
  return priceOrder({
    lines: [
      ...ticketLines(offer.line, tickets, offer.categories),
      ...(both && offer.pair ? ticketLines(offer.pair, n) : []),
    ],
    coupons: offer.coupons,
    buyer: offer.buyer,
    now: new Date(offer.now),
  });
};

/** The discounts under the price, e.g. "Mennyiségi kedvezmény (−20%)", in the Felületi szövegek's words. */
export const discountNote = (p: Priced, fill: (d: { label: string; percent: number }) => string) =>
  p.discounts.map((d) => fill({ label: d.label, percent: d.percent })).join(', ');
