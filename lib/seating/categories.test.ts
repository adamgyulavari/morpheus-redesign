import { describe, expect, it } from 'vitest';

import { applyCategories, priceRange, rowsMatcher, seatPrice } from './categories';
import { prepare, wishOptions } from './model';
import type { SeatMap } from './types';

/** Two floor sides of 3 rows, a balcony of 2 rows; 2 seats a row. */
const map: SeatMap = {
  version: 1,
  width: 100,
  height: 100,
  sections: [
    { id: 'bal', name: 'Földszint bal' },
    { id: 'jobb', name: 'Földszint jobb' },
    { id: 'erkely', name: 'Erkély', level: 'balcony' },
  ],
  seats: [
    ...['bal', 'jobb'].flatMap((section) =>
      [1, 2, 3].flatMap((row) =>
        [1, 2].map((seat) => ({
          id: `${section}-${row}-${seat}`,
          section,
          row: String(row),
          seat: String(seat),
          x: seat * 30,
          y: row * 30,
        })),
      ),
    ),
    ...[1, 2].flatMap((row) =>
      [1, 2].map((seat) => ({
        id: `erkely-${row}-${seat}`,
        section: 'erkely',
        row: String(row),
        seat: String(seat),
        x: seat * 30,
        y: 200 + row * 30,
      })),
    ),
  ],
};

describe('price categories', () => {
  it('reads row lists', () => {
    const m = rowsMatcher('1-3, 9');
    expect([1, 3, 4, 9].map((r) => m?.(String(r)))).toEqual([true, true, false, true]);
    expect(rowsMatcher('6–1')?.('4')).toBe(true);
    expect(rowsMatcher('')?.('17')).toBe(true);
    expect(rowsMatcher('B')?.('b')).toBe(true);
    expect(rowsMatcher('1-')).toBeNull();
    const ordinals = rowsMatcher('1.-6., 9.');
    expect(['1', '6', '7', '9', '09'].map((r) => ordinals?.(r))).toEqual([true, true, false, true, true]);
  });

  it("gives each seat its area's category, the rest the show's price", () => {
    const { map: m, problems } = applyCategories(map, [
      {
        id: 'a',
        name: 'A',
        price: 5900,
        areas: [
          { sections: ['bal', 'jobb'], rows: '1-2' },
          { sections: ['erkely'], rows: '1' },
        ],
      },
      { id: 'b', name: 'B', price: 4900, color: 'blue', areas: [{ sections: ['erkely'], rows: '2' }] },
    ]);
    expect(problems).toEqual([]);
    const cat = (id: string) => m.seats.find((s) => s.id === id)?.category;
    expect([cat('bal-1-1'), cat('jobb-2-2'), cat('erkely-1-1'), cat('erkely-2-2'), cat('bal-3-1')]).toEqual([
      'a',
      'a',
      'a',
      'b',
      undefined,
    ]);
    expect(m.categories?.map((c) => [c.name, c.price, c.color])).toEqual([
      ['A', 5900, '#d7edd3'],
      ['B', 4900, '#d6e6f5'],
    ]);
    expect(
      seatPrice(
        m,
        m.seats.find((s) => s.id === 'bal-3-1'),
        3900,
      ),
    ).toBe(3900);
    expect(priceRange(m, 3900)).toEqual({ min: 3900, max: 5900 });
  });

  it('refuses overlaps, empty categories, unknown sections and unreadable rows', () => {
    const { problems } = applyCategories(map, [
      { id: 'a', name: 'A', price: 1, areas: [{ rows: '1' }] },
      { id: 'b', name: 'B', price: 1, areas: [{ sections: ['bal'], rows: '1' }] },
      { id: 'c', name: 'C', price: 1, areas: [{ sections: ['erkely'], rows: '9' }] },
      { id: 'd', name: 'D', price: 1, areas: [{ sections: ['nincs'], rows: '1-' }] },
    ]);
    expect(problems.join(' ')).toMatch(/Több kategóriába.*Földszint bal, 1\. sor 1 \(A, B\)/);
    expect(problems.join(' ')).toMatch(/„C”: egy szék sem/);
    expect(problems.join(' ')).toMatch(/nincs ilyen rész: nincs/);
    expect(problems.join(' ')).toMatch(/nem értelmezhetők/);
  });

  it('without rules: no categories left on the map', () => {
    const withOld = {
      ...map,
      categories: [{ id: 'x', name: 'X' }],
      seats: map.seats.map((s) => ({ ...s, category: 'x' })),
    };
    const { map: m } = applyCategories(withOld, []);
    expect(m.categories).toBeUndefined();
    expect(m.seats.some((s) => s.category)).toBe(false);
  });
});

describe('"Legjobb ár": the cheapest seats', () => {
  const { map: priced } = applyCategories(map, [
    { id: 'a', name: 'A', price: 5900, areas: [{ sections: ['bal', 'jobb'], rows: '2-3' }] },
    { id: 'c', name: 'C', price: 3900, areas: [{ sections: ['bal', 'jobb'], rows: '1' }, { sections: ['erkely'] }] },
  ]);
  const p = prepare(priced);
  const priceOf = (s: { category?: string }) => seatPrice(priced, s, 4900);

  it('offered with prices, landing on the cheapest block', () => {
    const cheap = wishOptions(p, new Set(), 2, priceOf).find((o) => o.wish === 'cheap');
    expect(cheap?.seats.every((id) => priceOf(priced.seats.find((s) => s.id === id) ?? {}) === 3900)).toBe(true);
    // of the cheap ones, the floor's (the balcony ranks after it)
    expect(cheap?.seats[0]).toMatch(/^(bal|jobb)-1-/);
  });

  it('not offered without prices', () => {
    expect(wishOptions(p, new Set(), 2).some((o) => o.wish === 'cheap')).toBe(false);
  });
});
