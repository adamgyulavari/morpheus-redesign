import { describe, expect, it } from 'vitest';

import { discountNote, type PriceOffer, priceFor, ticketLines } from './offer';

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

describe('seats in price categories', () => {
  const categories = [
    { id: 'a', name: 'A', unitPrice: 5900 },
    { id: 'b', name: 'B', unitPrice: 4900 },
  ];
  const line = { kind: 'show' as const, show: 7, label: 'Az ördög — 2027. 02. 06.', unitPrice: 3900 };
  const bulk = {
    id: 2,
    label: 'Csoportos',
    value: { type: 'percent' as const, amount: 10 },
    scope: { kinds: ['show' as const], shows: [] },
    conditions: [{ type: 'minQuantity' as const, count: 4 }],
  };
  const offer = { line, categories, coupons: [bulk], buyer: { userId: null, roles: [] }, now: '2027-01-01T00:00:00Z' };

  it('a line per category, the dearest first', () => {
    const lines = ticketLines(line, ['b', 'a', undefined, 'a'], categories);
    expect(lines.map((l) => [l.label, l.quantity, l.unitPrice, l.category])).toEqual([
      ['Az ördög — 2027. 02. 06. (2 jegy, A)', 2, 5900, 'a'],
      ['Az ördög — 2027. 02. 06. (1 jegy, B)', 1, 4900, 'b'],
      ['Az ördög — 2027. 02. 06. (1 jegy)', 1, 3900, undefined],
    ]);
  });

  it('one price: one line as before', () => {
    expect(ticketLines(line, [undefined, undefined], categories)).toEqual([
      { ...line, label: 'Az ördög — 2027. 02. 06. (2 jegy)', quantity: 2 },
    ]);
  });

  it("the bulk discount counts the show's tickets in every category", () => {
    expect(priceFor(offer, ['a', 'a', 'b']).total).toBe(5900 * 2 + 4900);
    const four = priceFor(offer, ['a', 'a', 'b', 'b']);
    expect(four.list).toBe(5900 * 2 + 4900 * 2);
    expect(four.total).toBe(Math.round(5900 * 2 * 0.9) + Math.round(4900 * 2 * 0.9));
  });
});
