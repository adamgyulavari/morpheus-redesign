/**
 * Seats in words. The templates come from the caller (the site's texts), so the lib holds no
 * language; Hungarian ordinals ("12." for a numbered row or seat, a name like "B7" as it is) are
 * the one convention it knows, as the halls' own numbering does.
 */
import type { PlacedSeat, PreparedMap } from './model';
import { inOrder } from './model';

export type SeatTexts = {
  /** One seat: "{section}, {row} sor, {seat} szék". */
  seat: string;
  /** Seats in one row: "{section}, {row} sor, {seats} szék". */
  row: string;
};

/** "12" → "12.", "B7" → "B7". */
export const ordinal = (name: string) => (/^\d+$/.test(name) ? `${name}.` : name);

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '');

/** "Földszint bal, 2. sor, 1. szék" */
export function seatLabel(seat: Pick<PlacedSeat, 'sectionName' | 'row' | 'seat'>, texts: SeatTexts): string {
  return fill(texts.seat, { section: seat.sectionName, row: ordinal(seat.row), seat: ordinal(seat.seat) });
}

/**
 * The seats grouped by row: "Földszint bal, 2. sor, 1–2. szék" (a run of numbers as a range),
 * "…, 1., 3. szék" otherwise; one line per row.
 */
export function describeSeats(p: PreparedMap, ids: readonly string[], texts: SeatTexts): string[] {
  return describeSeatRows(p, ids, texts).map((r) => r.text);
}

/** The same, with each line's seats (their prices, beside it). */
export function describeSeatRows(
  p: PreparedMap,
  ids: readonly string[],
  texts: SeatTexts,
): { text: string; seats: PlacedSeat[] }[] {
  const rows = new Map<string, PlacedSeat[]>();
  for (const s of inOrder(p, ids)) {
    const key = `${s.section}|${s.row}`;
    rows.set(key, [...(rows.get(key) ?? []), s]);
  }
  return [...rows.values()].map((seats) => ({ text: rowText(seats, texts), seats }));
}

function rowText(seats: PlacedSeat[], texts: SeatTexts): string {
  const first = seats[0] as PlacedSeat;
  if (seats.length === 1) return seatLabel(first, texts);
  const names = seats.map((s) => s.seat);
  const numbers = names.every((n) => /^\d+$/.test(n)) ? names.map(Number).sort((a, b) => a - b) : null;
  const consecutive = numbers?.every((n, i) => i === 0 || n === (numbers[i - 1] ?? 0) + 1);
  const list =
    numbers && consecutive
      ? `${numbers[0]}–${numbers[numbers.length - 1]}.`
      : (numbers ? numbers.map(String) : names).map(ordinal).join(', ');
  return fill(texts.row, { section: first.sectionName, row: ordinal(first.row), seats: list });
}
