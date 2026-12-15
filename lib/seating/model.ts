/**
 * Working with a seat map: which seats sit next to each other, how far each is from the stage, and
 * from that, the seats to offer — the best block for a group, one per wish, the block nearest to
 * where a finger points or around a tapped seat. Pure functions over the map and the set of seats
 * that can't be had (sold, held, blocked).
 */
import type { Seat, SeatMap, Wish } from './types';
import { WISHES } from './types';

export const DEFAULT_SEAT_SIZE = 22;

export type PlacedSeat = Seat & {
  /** The seat's centre. */
  cx: number;
  cy: number;
  level: 'floor' | 'balcony';
  sectionName: string;
  /** Rows between this seat's row and the stage, on its level (0: the front row). */
  rowsAhead: number;
  /** Next to an aisle (an end of its block with more seats across the gap), not a wall. */
  aisle: boolean;
};

export type PreparedMap = {
  map: SeatMap;
  seats: PlacedSeat[];
  byId: Map<string, PlacedSeat>;
  /** Blocks of seats side by side (a row, split where it has a gap), left to right. */
  runs: PlacedSeat[][];
  /** The middle of the stage (or of the drawing), across. */
  axis: number;
  /** The distance between neighbouring seats' centres. */
  pitch: number;
  hasBalcony: boolean;
};

export function prepare(map: SeatMap): PreparedMap {
  const size = map.seatSize ?? DEFAULT_SEAT_SIZE;
  const stage = map.shapes?.find((s) => s.kind === 'stage');
  const axis = stage ? stage.x + stage.w / 2 : map.width / 2;
  const stageY = stage ? stage.y + stage.h / 2 : 0;
  const sectionOf = new Map(map.sections.map((s) => [s.id, s]));

  const seats: PlacedSeat[] = map.seats.map((s) => {
    const section = sectionOf.get(s.section);
    return {
      ...s,
      cx: s.x + size / 2,
      cy: s.y + size / 2,
      level: section?.level ?? 'floor',
      sectionName: section?.name ?? s.section,
      rowsAhead: 0,
      aisle: false,
    };
  });

  // rows on each level, nearest to the stage first (rows are seats at the same height)
  for (const level of ['floor', 'balcony'] as const) {
    const ys = [...new Set(seats.filter((s) => s.level === level).map((s) => Math.round(s.cy)))].sort(
      (a, b) => Math.abs(a - stageY) - Math.abs(b - stageY),
    );
    const rank = new Map(ys.map((y, i) => [y, i]));
    for (const s of seats) if (s.level === level) s.rowsAhead = rank.get(Math.round(s.cy)) ?? 0;
  }

  // blocks: a section's row, left to right, split where the gap is wider than a seat and a half
  const gap = size * 1.6;
  const rows = new Map<string, PlacedSeat[]>();
  for (const s of seats) {
    const key = `${s.section}|${s.row}|${Math.round(s.cy)}`;
    rows.set(key, [...(rows.get(key) ?? []), s]);
  }
  const runs: PlacedSeat[][] = [];
  for (const row of rows.values()) {
    row.sort((a, b) => a.x - b.x);
    let run: PlacedSeat[] = [];
    for (const s of row) {
      const last = run[run.length - 1];
      if (last && s.x - last.x > gap) {
        runs.push(run);
        run = [];
      }
      run.push(s);
    }
    if (run.length) runs.push(run);
  }

  // an aisle seat: an end of its block with another seat across the gap at the same height (not a wall)
  const atHeight = new Map<number, PlacedSeat[]>();
  for (const s of seats) {
    const y = Math.round(s.cy);
    atHeight.set(y, [...(atHeight.get(y) ?? []), s]);
  }
  const reach = size * 4;
  for (const run of runs) {
    const first = run[0];
    const last = run[run.length - 1];
    if (!first || !last) continue;
    const others = (atHeight.get(Math.round(first.cy)) ?? []).filter((s) => !run.includes(s));
    if (others.some((o) => o.cx < first.cx && first.cx - o.cx <= reach)) first.aisle = true;
    if (others.some((o) => o.cx > last.cx && o.cx - last.cx <= reach)) last.aisle = true;
  }

  const pitches = runs.flatMap((r) => r.slice(1).map((s, i) => s.cx - (r[i]?.cx ?? s.cx))).sort((a, b) => a - b);
  const pitch = pitches[Math.floor(pitches.length / 2)] ?? size * 1.2;

  return {
    map,
    seats,
    byId: new Map(seats.map((s) => [s.id, s])),
    runs,
    axis,
    pitch,
    hasBalcony: seats.some((s) => s.level === 'balcony'),
  };
}

/** Every block of `n` free seats side by side. */
export function freeBlocks(p: PreparedMap, unavailable: ReadonlySet<string>, n: number): PlacedSeat[][] {
  const out: PlacedSeat[][] = [];
  if (n < 1) return out;
  for (const run of p.runs)
    for (let i = 0; i + n <= run.length; i++) {
      const block = run.slice(i, i + n);
      if (!block.some((s) => unavailable.has(s.id))) out.push(block);
    }
  return out;
}

const middle = (block: PlacedSeat[]) => ((block[0]?.cx ?? 0) + (block[block.length - 1]?.cx ?? 0)) / 2;

/** A seat's ticket price (seats in price categories); without one, "cheap" isn't offered. */
export type PriceOf = (seat: PlacedSeat) => number;

/** How good a block is for a wish (lower is better), or null when it doesn't fit the wish. */
function score(p: PreparedMap, block: PlacedSeat[], wish: Wish, priceOf?: PriceOf): number | null {
  const first = block[0];
  if (!first) return null;
  // the cheapest block, and of those the best
  if (wish === 'cheap') {
    if (!priceOf) return null;
    const best = score(p, block, 'best');
    return best === null ? null : block.reduce((sum, s) => sum + priceOf(s), 0) * 1000 + best;
  }
  const balcony = first.level === 'balcony';
  if (wish === 'balcony' && !balcony) return null;
  if (wish === 'aisle' && !block.some((s) => s.aisle)) return null;
  const rows = first.rowsAhead;
  const off = Math.abs(middle(block) - p.axis) / p.pitch;
  let s = balcony && wish !== 'balcony' ? 40 : 0;
  s += rows * (wish === 'near' ? 2.2 : 1);
  s += off * (wish === 'centre' ? 1.6 : 0.55);
  // the very first rows are too close for most people, unless they ask for close
  if (wish !== 'near' && !balcony && rows < 2) s += 3 - rows;
  return s;
}

/** The best free block of `n` seats for a wish ([] when there is none). */
export function bestSeats(
  p: PreparedMap,
  unavailable: ReadonlySet<string>,
  n: number,
  wish: Wish = 'best',
  priceOf?: PriceOf,
): string[] {
  let best: PlacedSeat[] | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const block of freeBlocks(p, unavailable, n)) {
    const s = score(p, block, wish, priceOf);
    if (s !== null && s < bestScore) {
      bestScore = s;
      best = block;
    }
  }
  return best ? best.map((s) => s.id) : [];
}

export type WishOption = { wish: Wish; seats: string[] };

/**
 * The wishes worth offering now: each finds seats, and no two land on the same ones (in a hall with
 * the aisle down the middle, "central" and "by the aisle" are often the best seats themselves).
 * "best" comes first whenever anything is free.
 */
export function wishOptions(
  p: PreparedMap,
  unavailable: ReadonlySet<string>,
  n: number,
  priceOf?: PriceOf,
): WishOption[] {
  const seen = new Set<string>();
  const out: WishOption[] = [];
  for (const wish of WISHES) {
    if (wish === 'balcony' && !p.hasBalcony) continue;
    if (wish === 'cheap' && !priceOf) continue;
    const seats = bestSeats(p, unavailable, n, wish, priceOf);
    const key = sameSeatsKey(seats);
    if (!seats.length || seen.has(key)) continue;
    seen.add(key);
    out.push({ wish, seats });
  }
  return out;
}

/** The free block of `n` nearest to a point on the map (a finger dragged over the overview). */
export function nearestBlock(
  p: PreparedMap,
  unavailable: ReadonlySet<string>,
  n: number,
  x: number,
  y: number,
): string[] {
  let best: PlacedSeat[] | null = null;
  let d = Number.POSITIVE_INFINITY;
  for (const block of freeBlocks(p, unavailable, n)) {
    const dd = Math.abs(middle(block) - x) + Math.abs((block[0]?.cy ?? 0) - y) * 1.6;
    if (dd < d) {
      d = dd;
      best = block;
    }
  }
  return best ? best.map((s) => s.id) : [];
}

/**
 * The group placed on a tapped seat: the free block that holds it, with the seat as central as
 * possible; if none holds it (its neighbours are taken), the nearest block.
 */
export function blockAround(p: PreparedMap, unavailable: ReadonlySet<string>, n: number, seatId: string): string[] {
  const seat = p.byId.get(seatId);
  if (!seat) return [];
  let best: PlacedSeat[] | null = null;
  let d = Number.POSITIVE_INFINITY;
  for (const block of freeBlocks(p, unavailable, n)) {
    if (!block.includes(seat)) continue;
    const dd = Math.abs(middle(block) - seat.cx);
    if (dd < d) {
      d = dd;
      best = block;
    }
  }
  return best ? best.map((s) => s.id) : nearestBlock(p, unavailable, n, seat.cx, seat.cy);
}

/**
 * The group made bigger or smaller (the ticket count changed), staying where it is: a free block
 * of `n` that holds all of `ids` (more seats) or lies within them (fewer), as centred on them as
 * possible; if there is none, the free block nearest to them. `ids` themselves count as free.
 */
export function resizeBlock(
  p: PreparedMap,
  unavailable: ReadonlySet<string>,
  n: number,
  ids: readonly string[],
): string[] {
  const g = ids.flatMap((id) => p.byId.get(id) ?? []);
  if (!g.length) return [];
  const free = new Set([...unavailable].filter((id) => !ids.includes(id)));
  const x = (Math.min(...g.map((s) => s.cx)) + Math.max(...g.map((s) => s.cx))) / 2;
  const y = g.reduce((sum, s) => sum + s.cy, 0) / g.length;
  const mine = new Set(ids);
  let best: PlacedSeat[] | null = null;
  let d = Number.POSITIVE_INFINITY;
  for (const block of freeBlocks(p, free, n)) {
    const fits = n >= g.length ? g.every((s) => block.includes(s)) : block.every((s) => mine.has(s.id));
    if (!fits) continue;
    const dd = Math.abs(middle(block) - x);
    if (dd < d) {
      d = dd;
      best = block;
    }
  }
  return best ? best.map((s) => s.id) : nearestBlock(p, free, n, x, y);
}

/** Do the seats sit side by side, in one block? */
export function together(p: PreparedMap, ids: readonly string[]): boolean {
  if (ids.length < 2) return true;
  return p.runs.some((run) => {
    const at = ids.map((id) => run.findIndex((s) => s.id === id));
    if (at.some((i) => i < 0)) return false;
    return Math.max(...at) - Math.min(...at) === ids.length - 1;
  });
}

const byName = new Intl.Collator('hu', { numeric: true }).compare;

/** Seats in the order people read them: section (as in the map), row, then seat number. */
export function inOrder(p: PreparedMap, ids: readonly string[]): PlacedSeat[] {
  const sectionRank = new Map(p.map.sections.map((s, i) => [s.id, i]));
  return ids
    .map((id) => p.byId.get(id))
    .filter((s): s is PlacedSeat => Boolean(s))
    .sort(
      (a, b) =>
        (sectionRank.get(a.section) ?? 0) - (sectionRank.get(b.section) ?? 0) ||
        a.level.localeCompare(b.level) ||
        a.rowsAhead - b.rowsAhead ||
        byName(a.seat, b.seat) ||
        a.x - b.x,
    );
}

/** The same seats, whatever the order: for comparing choices. */
export const sameSeatsKey = (ids: readonly string[]) => [...ids].sort().join('|');

/**
 * The view from a group of seats, for the stage picture: how far (0 front row … 1 far back),
 * how much to the side (-1 left … 1 right, as seen from the stage's axis), from the balcony or not,
 * and how many rows sit in front.
 */
export function viewFrom(p: PreparedMap, ids: readonly string[]) {
  const seats = inOrder(p, ids);
  const first = seats[0];
  if (!first) return null;
  const floorRows = Math.max(1, ...p.seats.filter((s) => s.level === 'floor').map((s) => s.rowsAhead + 1));
  const balcony = first.level === 'balcony';
  const mid = seats.reduce((sum, s) => sum + s.cx, 0) / seats.length;
  const halfWidth = Math.max(1, ...p.seats.map((s) => Math.abs(s.cx - p.axis)));
  return {
    balcony,
    rowsAhead: first.rowsAhead,
    /** Rows on the floor: a balcony seat sees the stage from about as far as its back rows. */
    floorRows,
    distance: balcony ? 1 : Math.min(1, first.rowsAhead / Math.max(1, floorRows - 1)),
    side: Math.max(-1, Math.min(1, (mid - p.axis) / halfWidth)),
  };
}
