import { SEAT_MAP_VERSION, type SeatMap } from './types';

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/**
 * What is wrong with a seat map (empty: nothing). Checked when a venue or a show saves one, so the
 * picker and the reservations can trust it: ids unique, every seat in a known section, numbers
 * where numbers belong.
 */
export function seatMapProblems(value: unknown): string[] {
  const problems: string[] = [];
  if (!value || typeof value !== 'object') return ['A nézőtér nem objektum.'];
  const m = value as Partial<SeatMap>;
  if (m.version !== SEAT_MAP_VERSION) problems.push(`Ismeretlen verzió: ${String(m.version)}.`);
  if (!isNum(m.width) || !isNum(m.height) || m.width <= 0 || m.height <= 0)
    problems.push('A szélesség és a magasság pozitív szám legyen.');
  if (m.seatSize != null && (!isNum(m.seatSize) || m.seatSize <= 0)) problems.push('A székméret pozitív szám legyen.');
  if (!Array.isArray(m.sections) || !m.sections.length) problems.push('Nincs egy szekció sem.');
  if (!Array.isArray(m.seats) || !m.seats.length) problems.push('Nincs egy szék sem.');
  if (problems.length) return problems;

  const sections = new Set<string>();
  for (const s of m.sections ?? []) {
    if (!isText(s?.id) || !isText(s?.name)) problems.push('Minden szekciónak legyen azonosítója és neve.');
    else if (sections.has(s.id)) problems.push(`Kétszer szerepel a szekció: ${s.id}.`);
    else sections.add(s.id);
    if (s?.level != null && s.level !== 'floor' && s.level !== 'balcony')
      problems.push(`Ismeretlen szint: ${String(s.level)} (${s.id}).`);
  }
  const categories = new Set((m.categories ?? []).map((c) => c?.id));
  const ids = new Set<string>();
  const places = new Set<string>();
  for (const seat of m.seats ?? []) {
    const where = `${seat?.section ?? '?'} ${seat?.row ?? '?'}/${seat?.seat ?? '?'}`;
    if (!isText(seat?.id) || !isText(seat?.row) || !isText(seat?.seat)) {
      problems.push(`Hiányos szék: ${where}.`);
      continue;
    }
    if (ids.has(seat.id)) problems.push(`Kétszer szerepel a szék azonosítója: ${seat.id}.`);
    ids.add(seat.id);
    const place = `${seat.section}|${seat.row}|${seat.seat}`;
    if (places.has(place)) problems.push(`Két szék neve ugyanaz: ${where}.`);
    places.add(place);
    if (!sections.has(seat.section)) problems.push(`Ismeretlen szekció: ${where}.`);
    if (!isNum(seat.x) || !isNum(seat.y)) problems.push(`Hiányzó hely a rajzon: ${where}.`);
    if (seat.category != null && !categories.has(seat.category)) problems.push(`Ismeretlen árkategória: ${where}.`);
  }
  for (const s of m.shapes ?? [])
    if (!['stage', 'entrance', 'other'].includes(s?.kind) || ![s.x, s.y, s.w, s.h].every(isNum))
      problems.push('Hibás alakzat a rajzon.');
  return problems;
}

export function isSeatMap(value: unknown): value is SeatMap {
  return seatMapProblems(value).length === 0;
}
