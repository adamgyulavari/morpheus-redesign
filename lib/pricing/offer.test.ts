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

describe('priceFor, two shows together', () => {
  const pair: PriceOffer = {
    line: { kind: 'show', show: 1, label: 'Az egérfogó', unitPrice: 5500 },
    pair: { kind: 'show', show: 2, label: 'Család ellen nincs orvosság', unitPrice: 5500 },
    coupons: [
      {
        id: 3,
        label: 'Két előadás',
        value: { type: 'percent', amount: 10 },
        scope: { kinds: ['show'], shows: [1, 2] },
        conditions: [{ type: 'minItems', count: 2 }],
      },
    ],
    buyer: { userId: null, roles: [] },
    now: '2027-01-10T12:00:00.000Z',
  };
  it('as many tickets for both, the pair discount only with both', () => {
    expect(priceFor(pair, 2).total).toBe(11000);
    const both = priceFor(pair, 2, true);
    expect([both.list, both.total, both.lines.length]).toEqual([22000, 19800, 2]);
    expect(both.discounts.map((d) => d.amount)).toEqual([2200]);
  });
  it('a page without a pair ignores the switch', () => {
    expect(priceFor({ ...pair, pair: undefined }, 2, true).total).toBe(11000);
  });
});
