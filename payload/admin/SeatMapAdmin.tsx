'use client';

/**
 * Előadások → Jegyek, a seated show: the hall with who sits where. Free and blocked seats are
 * picked by clicking (several, one by one); picked free seats can be blocked or given as
 * tiszteletjegy (the side form), picked blocked ones let go. A taken seat shows its booking.
 * Inline styles: the admin has none of the site's CSS.
 */
import { useMemo } from 'react';

import { formatHuf } from '@/lib/format';
import { describeSeats, type PlacedSeat, prepare, type SeatMap, type SeatTexts, seatLabel } from '@/lib/seating';

export type SeatKind = 'free' | 'blocked' | 'paid' | 'free-booking' | 'complimentary' | 'waiting';

/** The colors of the admin map (not the show's theme: staff need the kinds apart, not the look). */
export const KIND: Record<SeatKind, { label: string; fill: string; stroke: string }> = {
  free: { label: 'Szabad', fill: '#ffffff', stroke: '#4f8a4a' },
  paid: { label: 'Fizetve', fill: '#2f6f73', stroke: '#1f4e51' },
  'free-booking': { label: 'Ingyenes', fill: '#6aa5a8', stroke: '#2f6f73' },
  complimentary: { label: 'Tiszteletjegy', fill: '#7a5ea8', stroke: '#563f7d' },
  waiting: { label: 'Fizetésre vár', fill: '#e8a33d', stroke: '#b07419' },
  blocked: { label: 'Zárolt', fill: 'url(#blocked)', stroke: '#8a8a8a' },
};
const PICKED = '#b8472a';

type Props = {
  map: SeatMap;
  texts: SeatTexts;
  kinds: Record<string, SeatKind>;
  /** Hover text of a taken seat: who has it. */
  who: Record<string, string>;
  picked: string[];
  /** The booking whose seats are lit (its row clicked, or one of its seats). */
  lit: string[];
  onPick: (ids: string[]) => void;
  onBooking: (seat: string) => void;
};

export default function SeatMapAdmin({ map, texts, kinds, who, picked, lit, onPick, onBooking }: Props) {
  const p = useMemo(() => prepare(map), [map]);
  const size = map.seatSize ?? 22;
  const pickedSet = new Set(picked);
  const litSet = new Set(lit);
  const kindOf = (id: string): SeatKind => kinds[id] ?? 'free';
  // what is picked must be one kind: free (to block or give) or blocked (to let go)
  const pickKind = picked.length ? kindOf(picked[0] as string) : null;
  // price categories: a free seat in its category's color (Árkategóriák)
  const categories = new Map((map.categories ?? []).map((c) => [c.id, c]));
  const categoryOf = (s: PlacedSeat) => (s.category ? categories.get(s.category) : undefined);

  const click = (s: PlacedSeat, shift: boolean) => {
    const k = kindOf(s.id);
    if (k !== 'free' && k !== 'blocked') return onBooking(s.id);
    if (pickedSet.has(s.id)) return onPick(picked.filter((id) => id !== s.id));
    // another kind: a new choice
    if (pickKind && pickKind !== k) return onPick([s.id]);
    // shift: the seats of the row between the last picked and this one, of the same kind
    const last = picked.length ? p.byId.get(picked[picked.length - 1] as string) : undefined;
    if (shift && last && sameRow(last, s)) {
      const lo = Math.min(last.x, s.x);
      const hi = Math.max(last.x, s.x);
      const between = p.seats
        .filter((x) => sameRow(x, s) && x.x >= lo && x.x <= hi && kindOf(x.id) === k)
        .map((x) => x.id);
      return onPick([...new Set([...picked, ...between])]);
    }
    onPick([...picked, s.id]);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', fontSize: 12 }}>
        {(Object.keys(KIND) as SeatKind[]).map((k) => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <svg width={12} height={12} aria-hidden="true">
              <rect x={0.5} y={0.5} width={11} height={11} rx={3} fill={KIND[k].fill} stroke={KIND[k].stroke} />
            </svg>
            {KIND[k].label}
          </span>
        ))}
      </div>
      {categories.size > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', fontSize: 12 }}>
          {[...categories.values()].map((c) => (
            <span key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <svg width={12} height={12} aria-hidden="true">
                <rect x={0.5} y={0.5} width={11} height={11} rx={3} fill={c.color} stroke={c.outline} />
              </svg>
              {c.name}
              {c.price !== undefined ? ` · ${formatHuf(c.price)}` : ''}
            </span>
          ))}
        </div>
      )}
      <svg
        viewBox={`0 0 ${map.width} ${map.height}`}
        role="img"
        aria-label="A nézőtér: kattints a székekre a kijelöléshez"
        style={{ width: '100%', height: 'auto', maxHeight: '70vh', background: '#fff', borderRadius: 8 }}
      >
        <Stripes />
        {(map.shapes ?? [])
          .filter((s) => s.kind === 'stage')
          .map((s) => {
            const h = Math.min(s.h, 44);
            return (
              <g key={`${s.x}-${s.y}`}>
                <rect x={s.x} y={s.y + s.h - h} width={s.w} height={h} rx={12} fill="#0b3a3f" />
                <text
                  x={s.x + s.w / 2}
                  y={s.y + s.h - h / 2}
                  dominantBaseline="central"
                  textAnchor="middle"
                  fontSize={18}
                  fontWeight={600}
                  letterSpacing="0.14em"
                  fill="#f4efe6"
                >
                  SZÍNPAD
                </text>
              </g>
            );
          })}
        {(map.labels ?? []).map((l) => (
          <text key={`${l.x}-${l.y}`} x={l.x} y={l.y} fontSize={14} fill="#5b6b6d" textAnchor="middle">
            {l.text}
          </text>
        ))}
        {p.seats.map((s) => {
          const k = kindOf(s.id);
          const on = pickedSet.has(s.id);
          const hot = litSet.has(s.id);
          const category = categoryOf(s);
          const title = [seatLabel(s, texts), category?.name, who[s.id] ?? KIND[k].label].filter(Boolean).join(' — ');
          const free = k === 'free' && category;
          return (
            // biome-ignore lint/a11y/useSemanticElements: an SVG seat; the list below is the accessible way
            <g
              key={s.id}
              role="button"
              tabIndex={-1}
              onClick={(e) => click(s, e.shiftKey)}
              onKeyDown={() => undefined}
              style={{ cursor: 'pointer' }}
            >
              <title>{title}</title>
              <rect
                x={s.x + 1}
                y={s.y + 1}
                width={size - 2}
                height={size - 2}
                rx={5}
                fill={on ? PICKED : free ? category.color : KIND[k].fill}
                stroke={on ? PICKED : hot ? '#10292c' : free ? category.outline : KIND[k].stroke}
                strokeWidth={hot ? 3.5 : 1.5}
              />
              <text
                x={s.x + size / 2}
                y={s.y + size / 2}
                dominantBaseline="central"
                textAnchor="middle"
                fontSize={Math.round(size * 0.45)}
                fill={on || ['paid', 'complimentary'].includes(k) ? '#fff' : '#33484a'}
                style={{ pointerEvents: 'none' }}
              >
                {s.seat}
              </text>
            </g>
          );
        })}
      </svg>
      <p style={{ margin: 0, fontSize: 13, opacity: 0.75 }}>
        Kattints a szabad vagy zárolt székekre a kijelöléshez (Shift+kattintás: a sorban az előzőig mind). Foglalt
        székre kattintva a foglalása látszik.
      </p>
      {picked.length > 0 && (
        <p style={{ margin: 0, fontWeight: 600 }}>
          Kijelölve ({picked.length}): {describeSeats(p, picked, texts).join(' · ')}
        </p>
      )}
    </div>
  );
}

const sameRow = (a: PlacedSeat, b: PlacedSeat) => a.section === b.section && a.row === b.row;

/** The blocked seats' hatch (once, in the hall's drawing; the legend uses it too). */
function Stripes() {
  return (
    <defs>
      <pattern id="blocked" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={6} height={6} fill="#d6d6d6" />
        <rect width={3} height={6} fill="#9a9a9a" />
      </pattern>
    </defs>
  );
}
