import { describe, expect, it } from 'vitest';

import { discountNote, type PriceOffer, priceFor } from './offer';

const offer: PriceOffer = {
  line: { kind: 'show', show: 8, label: 'A Premier', unitPrice: 3500 },
  coupons: [
    {
      id: 2,
      label: 'Mennyiségi kedvezmény',
      value: { type: 'percent', amount: 20 },
      scope: { kinds: ['show'], shows: [8] },
      conditions: [{ type: 'minQuantity', count: 10 }],
    },
  ],
  buyer: { userId: null, roles: [] },
  now: '2027-01-10T12:00:00.000Z',
};

describe('priceFor', () => {
  it('prices any count of the ticket, its coupons included', () => {
    expect([1, 9, 10, 12].map((n) => priceFor(offer, n).total)).toEqual([3500, 31500, 28000, 33600]);
  });
  it('says which discounts, in the given words', () => {
    const note = (n: number) => discountNote(priceFor(offer, n), (d) => `${d.label} (−${d.percent}%)`);
    expect(note(9)).toBe('');
    expect(note(10)).toBe('Mennyiségi kedvezmény (−20%)');
  });
});
