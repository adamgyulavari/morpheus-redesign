/**
 * Price categories: a show's seats grouped by price, given as areas ("Földszint bal oldal and
 * jobb oldal, rows 1–6") rather than seat by seat. Applied to the show's own copy of the map when
 * it is saved: each seat gets the one category whose area holds it.
 */
import type { Seat, SeatCategory, SeatMap } from './types';

/** The light fill and outline of a category, as the free seat's (the free seat's own is green). */
export const CATEGORY_COLORS = {
  green: { label: 'Zöld', color: '#d7edd3', outline: '#4f8a4a' },
  blue: { label: 'Kék', color: '#d6e6f5', outline: '#3b6fa0' },
  yellow: { label: 'Sárga', color: '#f6ebc4', outline: '#a07f12' },
  purple: { label: 'Lila', color: '#e6dcf2', outline: '#6e4fa0' },
  pink: { label: 'Rózsaszín', color: '#f5d9e1', outline: '#a04a66' },
} as const;
export type CategoryColor = keyof typeof CATEGORY_COLORS;
const COLOR_ORDER = Object.keys(CATEGORY_COLORS) as CategoryColor[];

export type CategoryArea = {
  /** Section ids; none: every section. */
  sections?: readonly string[] | null;
  /** "1-6", "1–6, 9", "A"; empty: every row. */
  rows?: string | null;
};

export type CategoryRule = {
  id: string;
  name: string;
  price: number;
  color?: CategoryColor | null;
  areas: readonly CategoryArea[];
};

/** A row list ("1-6, 9", also as ordinals: "1.-6., 9.") as a test; null: it can't be read. */
export function rowsMatcher(text: string | null | undefined): ((row: string) => boolean) | null {
  const parts = (text ?? '')
    .split(/[,;]/)
    // "1.-6." and "9." as written in Hungarian: the dots go
    .map((p) => p.replace(/\.(?=\s*(?:[-–—]|$))/g, '').trim())
    .filter(Boolean);
  if (!parts.length) return () => true;
  const tests: ((row: string) => boolean)[] = [];
  for (const part of parts) {
    const range = part.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (range) {
      const [from, to] = [Number(range[1]), Number(range[2])].sort((a, b) => a - b) as [number, number];
      tests.push((row) => /^\d+$/.test(row.trim()) && Number(row) >= from && Number(row) <= to);
    } else if (/^\d+$/.test(part)) {
      tests.push((row) => /^\d+$/.test(row.trim()) && Number(row) === Number(part));
    } else if (/^[\p{L}\d]+$/u.test(part)) {
      tests.push((row) => row.trim().toLowerCase() === part.toLowerCase());
    } else return null;
  }
  return (row) => tests.some((t) => t(row));
}

const inArea = (seat: Seat, area: CategoryArea, rows: (row: string) => boolean) =>
  (!area.sections?.length || area.sections.includes(seat.section)) && rows(seat.row);

/**
 * The map with the categories (their seats, prices and colors); `problems` in the admin's words
 * when a rule can't be applied (then the map is not to be saved).
 */
export function applyCategories(map: SeatMap, rules: readonly CategoryRule[]): { map: SeatMap; problems: string[] } {
  const problems: string[] = [];
  const sectionName = new Map(map.sections.map((s) => [s.id, s.name]));
  const seatName = (s: Seat) => `${sectionName.get(s.section) ?? s.section}, ${s.row}. sor ${s.seat}`;
  const tests = rules.map((rule) =>
    rule.areas.map((area) => {
      for (const id of area.sections ?? [])
        if (!sectionName.has(id)) problems.push(`„${rule.name}”: a nézőtéren nincs ilyen rész: ${id}.`);
      const rows = rowsMatcher(area.rows);
      if (!rows) problems.push(`„${rule.name}”: a sorok nem értelmezhetők: „${area.rows}” (pl. „1-6” vagy „1-6, 9”).`);
      return { area, rows: rows ?? (() => false) };
    }),
  );
  const counts = rules.map(() => 0);
  const twice: string[] = [];
  const seats = map.seats.map((seat) => {
    const { category: _, ...plain } = seat;
    const hits = rules.flatMap((_rule, i) =>
      tests[i]?.some((t) => t.area && inArea(seat, t.area, t.rows)) ? [i] : [],
    );
    if (hits.length > 1) twice.push(`${seatName(seat)} (${hits.map((i) => rules[i]?.name).join(', ')})`);
    for (const i of hits) counts[i] = (counts[i] ?? 0) + 1;
    const first = hits[0];
    if (first === undefined) return plain;
    return { ...plain, category: rules[first]?.id };
  });
  if (twice.length)
    problems.push(
      `Több kategóriába is tartozó székek: ${twice.slice(0, 5).join('; ')}${twice.length > 5 ? ` és még ${twice.length - 5}` : ''}.`,
    );
  rules.forEach((rule, i) => {
    if (!counts[i]) problems.push(`„${rule.name}”: egy szék sem tartozik ide.`);
  });
  const categories: SeatCategory[] = rules.map((rule, i) => {
    const color = CATEGORY_COLORS[rule.color ?? COLOR_ORDER[i % COLOR_ORDER.length] ?? 'green'];
    return {
      id: rule.id,
      name: rule.name,
      price: Math.max(0, Math.round(rule.price)),
      color: color.color,
      outline: color.outline,
    };
  });
  const { categories: _old, ...rest } = map;
  return { map: { ...rest, seats, ...(categories.length ? { categories } : {}) }, problems };
}

/** A seat's ticket price: its category's, or the show's own. */
export function seatPrice(map: Pick<SeatMap, 'categories'>, seat: Pick<Seat, 'category'> | undefined, base: number) {
  const c = seat?.category ? map.categories?.find((x) => x.id === seat.category) : undefined;
  return c?.price ?? base;
}

/** The lowest and highest ticket price of the map's seats (the show's own price for the ones without a category). */
export function priceRange(map: Pick<SeatMap, 'categories' | 'seats'>, base: number): { min: number; max: number } {
  const prices = new Set(map.seats.map((s) => seatPrice(map, s, base)));
  if (!prices.size) return { min: base, max: base };
  return { min: Math.min(...prices), max: Math.max(...prices) };
}
