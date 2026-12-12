import { describe, expect, it } from 'vitest';

import {
  bestSeats,
  blockAround,
  describeSeats,
  freeBlocks,
  nearestBlock,
  prepare,
  resizeBlock,
  type Seat,
  type SeatMap,
  sameSeatsKey,
  seatMapProblems,
  together,
  viewFrom,
  wishOptions,
} from './index';

/**
 * A hall laid out like Dunakeszi's (the real maps live on the venues, not in the repo): two floor
 * sides of 17 rows × 10 seats with the aisle between them (seat 1 at the aisle), and a balcony —
 * two sides of 5 rows (4–5 seats) and a middle of 3 rows × 7.
 */
function testHall(): SeatMap {
  const seats: Seat[] = [];
  const add = (
    section: string,
    rows: number,
    perRow: (row: number) => number,
    x: (n: number) => number,
    y0: number,
  ) => {
    for (let r = 1; r <= rows; r++)
      for (let n = 1; n <= perRow(r); n++)
        seats.push({
          id: `${section}-${r}-${n}`,
          section,
          row: String(r),
          seat: String(n),
          x: x(n),
          y: y0 + (r - 1) * 30,
        });
  };
  add(
    'foldszint-bal-oldal',
    17,
    () => 10,
    (n) => 302 - (n - 1) * 26,
    183,
  );
  add(
    'foldszint-jobb-oldal',
    17,
    () => 10,
    (n) => 377 + (n - 1) * 26,
    183,
  );
  add(
    'erkely-bal-oldal',
    5,
    (r) => (r <= 3 ? 5 : 4),
    (n) => 139 - (n - 1) * 26,
    886,
  );
  add(
    'erkely-kozep',
    3,
    () => 7,
    (n) => 410 - (n - 1) * 26,
    886,
  );
  add(
    'erkely-jobb-oldal',
    5,
    (r) => (r <= 3 ? 5 : 4),
    (n) => 517 + (n - 1) * 26,
    886,
  );
  return {
    version: 1,
    width: 684,
    height: 1091,
    seatSize: 22,
    sections: [
      { id: 'foldszint-bal-oldal', name: 'Földszint bal oldal', level: 'floor' },
      { id: 'foldszint-jobb-oldal', name: 'Földszint jobb oldal', level: 'floor' },
      { id: 'erkely-bal-oldal', name: 'Erkély bal oldal', level: 'balcony' },
      { id: 'erkely-kozep', name: 'Erkély közép', level: 'balcony' },
      { id: 'erkely-jobb-oldal', name: 'Erkély jobb oldal', level: 'balcony' },
    ],
    seats,
    shapes: [
      { kind: 'stage', label: 'Színpad', x: 142, y: 25, w: 400, h: 120 },
      { kind: 'entrance', label: 'Bejárat', x: 300, y: 792, w: 100, h: 50 },
    ],
  };
}

const hall = testHall();
const duna = prepare(hall);
/** The same hall without its balcony. */
const floorOnly: SeatMap = {
  ...hall,
  sections: hall.sections.filter((s) => s.level !== 'balcony'),
  seats: hall.seats.filter((s) => s.section.startsWith('foldszint')),
};
const none = new Set<string>();
const texts = { seat: '{section}, {row} sor, {seat} szék', row: '{section}, {row} sor, {seats} szék' };
const seat = (section: string, row: string, name: string) =>
  duna.seats.find((s) => s.sectionName === section && s.row === row && s.seat === name);

describe('the test hall', () => {
  it('is a valid seat map', () => {
    expect(seatMapProblems(hall)).toEqual([]);
    expect(hall.seats).toHaveLength(407);
  });
});

describe('a prepared map', () => {
  it('counts rows from the stage, per level', () => {
    expect(seat('Földszint bal oldal', '1', '1')?.rowsAhead).toBe(0);
    expect(seat('Földszint bal oldal', '17', '1')?.rowsAhead).toBe(16);
    expect(seat('Erkély közép', '1', '1')?.rowsAhead).toBe(0);
    expect(seat('Erkély közép', '1', '1')?.level).toBe('balcony');
  });
  it('knows the aisle seats (the middle aisle), not the walls', () => {
    expect(seat('Földszint bal oldal', '5', '1')?.aisle).toBe(true);
    expect(seat('Földszint jobb oldal', '5', '1')?.aisle).toBe(true);
    expect(seat('Földszint bal oldal', '5', '10')?.aisle).toBe(false);
    expect(seat('Földszint jobb oldal', '5', '10')?.aisle).toBe(false);
  });
  it('blocks are rows of one side: never across the aisle', () => {
    expect(freeBlocks(duna, none, 11)).toEqual([]);
    expect(freeBlocks(duna, none, 10)).toHaveLength(34);
  });
});

describe('choosing seats', () => {
  it('the best two: together, on the floor, not in the first two rows, central', () => {
    const ids = bestSeats(duna, none, 2);
    expect(ids).toHaveLength(2);
    expect(together(duna, ids)).toBe(true);
    const [a] = ids.map((id) => duna.byId.get(id));
    expect(a?.level).toBe('floor');
    expect(a?.rowsAhead).toBe(2);
    expect(ids.some((id) => duna.byId.get(id)?.aisle)).toBe(true);
  });
  it('never offers what is taken', () => {
    const first = bestSeats(duna, none, 2);
    const taken = new Set(first);
    const next = bestSeats(duna, taken, 2);
    expect(next.some((id) => taken.has(id))).toBe(false);
  });
  it('near: the front row', () => {
    const ids = bestSeats(duna, none, 2, 'near');
    expect(duna.byId.get(ids[0] ?? '')?.rowsAhead).toBe(0);
  });
  it('balcony: only the balcony; nothing when it is full', () => {
    const ids = bestSeats(duna, none, 3, 'balcony');
    expect(ids.every((id) => duna.byId.get(id)?.level === 'balcony')).toBe(true);
    const balcony = new Set(duna.seats.filter((s) => s.level === 'balcony').map((s) => s.id));
    expect(bestSeats(duna, balcony, 1, 'balcony')).toEqual([]);
  });
  it('the wishes on offer: best first, none twice the same, none empty', () => {
    const options = wishOptions(duna, none, 2);
    expect(options[0]?.wish).toBe('best');
    const keys = options.map((o) => sameSeatsKey(o.seats));
    expect(new Set(keys).size).toBe(keys.length);
    expect(options.every((o) => o.seats.length === 2)).toBe(true);
    // a hall without a balcony doesn't offer it
    expect(wishOptions(prepare(floorOnly), none, 2).map((o) => o.wish)).not.toContain('balcony');
  });
  it('a group too big for any block: nothing to offer', () => {
    expect(wishOptions(duna, none, 11)).toEqual([]);
  });
  it('around a tapped seat: the block holding it, the seat in the middle', () => {
    const tapped = seat('Földszint jobb oldal', '9', '5');
    const ids = blockAround(duna, none, 3, tapped?.id ?? '');
    expect(ids).toContain(tapped?.id);
    expect(ids.map((id) => duna.byId.get(id)?.seat).sort()).toEqual(['4', '5', '6']);
  });
  it('around a seat with its neighbours taken: the nearest block instead', () => {
    const tapped = seat('Földszint jobb oldal', '9', '5');
    const taken = new Set(['4', '6'].map((n) => seat('Földszint jobb oldal', '9', n)?.id ?? ''));
    const ids = blockAround(duna, taken, 2, tapped?.id ?? '');
    expect(ids).toHaveLength(2);
    expect(ids.some((id) => taken.has(id))).toBe(false);
  });
  it('one more ticket: the group stays, a seat added beside it', () => {
    const two = ['4', '5'].map((n) => seat('Földszint jobb oldal', '9', n)?.id ?? '');
    const ids = resizeBlock(duna, none, 3, two);
    expect(ids).toEqual(expect.arrayContaining(two));
    expect(ids.map((id) => duna.byId.get(id)?.row)).toEqual(['9', '9', '9']);
  });
  it('one less: a seat let go, the rest kept', () => {
    const three = ['4', '5', '6'].map((n) => seat('Földszint jobb oldal', '9', n)?.id ?? '');
    const ids = resizeBlock(duna, none, 2, three);
    expect(ids.every((id) => three.includes(id))).toBe(true);
    expect(ids).toHaveLength(2);
  });
  it('one more where the row is full: the nearest block, not the best seats', () => {
    const row = (n: string) => seat('Földszint jobb oldal', '9', n)?.id ?? '';
    const taken = new Set([row('3'), row('6')]);
    const ids = resizeBlock(duna, taken, 3, [row('4'), row('5')]);
    expect(ids).toHaveLength(3);
    expect(ids.some((id) => taken.has(id))).toBe(false);
    const rows = ids.map((id) => Number(duna.byId.get(id)?.row));
    expect(Math.min(...rows)).toBeGreaterThanOrEqual(8);
    expect(Math.max(...rows)).toBeLessThanOrEqual(10);
  });
  it('nearest to a point: the block under the finger', () => {
    const target = seat('Erkély közép', '2', '4');
    const ids = nearestBlock(duna, none, 1, target?.cx ?? 0, target?.cy ?? 0);
    expect(ids).toEqual([target?.id]);
  });
});

describe('in words and pictures', () => {
  it('a run of seats as a range, one line per row', () => {
    const ids = ['1', '2'].map((n) => seat('Földszint bal oldal', '3', n)?.id ?? '');
    expect(describeSeats(duna, ids, texts)).toEqual(['Földszint bal oldal, 3. sor, 1–2. szék']);
    const apart = [seat('Földszint bal oldal', '3', '1')?.id ?? '', seat('Földszint jobb oldal', '4', '7')?.id ?? ''];
    expect(describeSeats(duna, apart, texts)).toEqual([
      'Földszint bal oldal, 3. sor, 1. szék',
      'Földszint jobb oldal, 4. sor, 7. szék',
    ]);
  });
  it('names that are not numbers stay as they are', () => {
    const nk = prepare({
      ...floorOnly,
      sections: [{ id: 'nezoter', name: 'Nézőtér' }],
      seats: [{ id: 'nezoter-1-b7', section: 'nezoter', row: '1', seat: 'B7', x: 100, y: 183 }],
    });
    const b = nk.seats.find((s) => s.row === '1' && s.seat === 'B7');
    expect(describeSeats(nk, [b?.id ?? ''], texts)).toEqual(['Nézőtér, 1. sor, B7 szék']);
  });
  it('the view: front row, back row, the side, the balcony', () => {
    expect(viewFrom(duna, [seat('Földszint bal oldal', '1', '1')?.id ?? ''])).toMatchObject({
      distance: 0,
      rowsAhead: 0,
      balcony: false,
    });
    expect(viewFrom(duna, [seat('Földszint bal oldal', '17', '1')?.id ?? ''])?.distance).toBe(1);
    expect(viewFrom(duna, [seat('Földszint bal oldal', '5', '10')?.id ?? ''])?.side).toBeLessThan(-0.7);
    expect(viewFrom(duna, [seat('Erkély közép', '1', '4')?.id ?? ''])?.balcony).toBe(true);
    expect(viewFrom(duna, [])).toBeNull();
  });
});

describe('a broken map', () => {
  it('names its problems', () => {
    const map = structuredClone(hall);
    const [a, b] = map.seats;
    if (a && b) b.id = a.id;
    map.seats.push({ id: 'x', section: 'nincs', row: '1', seat: '1', x: 0, y: 0 });
    const problems = seatMapProblems(map);
    expect(problems.some((p) => p.includes('Kétszer szerepel a szék'))).toBe(true);
    expect(problems.some((p) => p.includes('Ismeretlen szekció'))).toBe(true);
    expect(seatMapProblems(null)).toHaveLength(1);
  });
});
