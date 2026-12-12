/**
 * A price the checkout page works out itself as the buyer changes the number of tickets: one line
 * without its quantity, and the coupons that may touch it (the server prices the order again).
 * No server code: the checkout's client components import it.
 */
import { type Buyer, type CouponRule, type Priced, type PriceLine, priceOrder } from './engine';

export type PriceOffer = {
  line: Omit<PriceLine, 'quantity'>;
  coupons: CouponRule[];
  buyer: Buyer;
  /** When the page was made (a coupon's dates are checked against it). */
  now: string;
};

export const priceFor = (offer: PriceOffer, quantity: number): Priced =>
  priceOrder({
    lines: [{ ...offer.line, quantity }],
    coupons: offer.coupons,
    buyer: offer.buyer,
    now: new Date(offer.now),
  });

/** The discounts under the price, e.g. "Mennyiségi kedvezmény (−20%)", in the Felületi szövegek's words. */
export const discountNote = (p: Priced, fill: (d: { label: string; percent: number }) => string) =>
  p.discounts.map((d) => fill({ label: d.label, percent: d.percent })).join(', ');
