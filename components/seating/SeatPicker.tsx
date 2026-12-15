'use client';

/**
 * Choosing seats on a hall's map. The best seats for the number of tickets come preselected; the
 * wishes offer other spots (only the ones that find seats, none twice). The overview places the
 * whole group where it is tapped or dragged ("Együtt") or seat by seat ("Egyenként"). "Nagyítás"
 * shows the seats at button size, with the row numbers pinned at the side, the section in view and
 * a mini map: dragging moves the map, a tap places the group. On a phone the zoom takes the whole
 * screen; on a wide screen it opens in place of the overview.
 *
 * Plain data in, the chosen seats out: the page holds them on the server (onNext).
 */
import { type PointerEvent, useEffect, useMemo, useRef, useState } from 'react';

import CountStepper from '@/components/forms/CountStepper';
import { ArrowRight } from '@/components/icons';
import { useUi } from '@/components/UiStrings';
import { fill, formatHuf } from '@/lib/format';
import { discountNote, type PriceOffer, priceFor } from '@/lib/pricing/offer';
import {
  blockAround,
  describeSeats,
  inOrder,
  nearestBlock,
  type PlacedSeat,
  type PreparedMap,
  prepare,
  resizeBlock,
  type SeatMap,
  type SeatShape,
  type SeatTheme,
  sameSeatsKey,
  seatLabel,
  seatPrice,
  themeOf,
  together,
  type Wish,
  wishOptions,
} from '@/lib/seating';

import SeatLines from './SeatLines';
import StageView from './StageView';

type Mode = 'together' | 'single';

type Props = {
  map: SeatMap;
  /** Taken by others or blocked. */
  unavailable: string[];
  /** Seats this browser already holds (back from the details, or from logging in). */
  initial?: string[];
  /** How many tickets to start with (back after some seats went: still as many as asked for). */
  startCount?: number;
  max: number;
  /** Under the count when more was typed than `max`. */
  tooMany?: string;
  /** One ticket's price. */
  price: number;
  /** The ticket with its coupons: the total for the seats picked, discounts included. */
  offer?: PriceOffer;
  /** "Tovább": the page holds them; an error (and the seats that went) comes back. */
  onNext: (seats: string[]) => Promise<{ error?: string; taken?: string[] } | undefined>;
  /** Taken seats again (a refresh while the map is open). */
  refresh?: () => Promise<string[] | null>;
  /** Exactly this many seats, no counter and no prices (tickets already paid for: new seats for them). */
  fixed?: number;
  /** The show's date and place, under the heading. */
  about?: string[];
  /** The button's text instead of "Tovább". */
  nextLabel?: string;
};

const WISH_TEXT: Record<Wish, 'wishBest' | 'wishCheap' | 'wishNear' | 'wishCentre' | 'wishAisle' | 'wishBalcony'> = {
  best: 'wishBest',
  cheap: 'wishCheap',
  near: 'wishNear',
  centre: 'wishCentre',
  aisle: 'wishAisle',
  balcony: 'wishBalcony',
};

/** Seats at button size when zoomed (px). */
const ZOOM_SEAT = 32;
/** Room on the left of the zoomed map for the pinned row numbers. */
const GUTTER = 34;
const REFRESH_MS = 30_000;

export default function SeatPicker({
  map,
  unavailable,
  initial = [],
  startCount,
  max,
  tooMany = '',
  price,
  offer,
  onNext,
  refresh,
  fixed,
  nextLabel,
  about = [],
}: Props) {
  const { seating: t } = useUi();
  const p = useMemo(() => prepare(map), [map]);
  const theme = useMemo(() => themeOf(map), [map]);
  // seats in price categories, priced: "Legjobb ár" finds the cheapest
  const priceOf = useMemo(
    () =>
      map.categories?.length && fixed === undefined && price > 0
        ? (s: PlacedSeat) => seatPrice(map, s, price)
        : undefined,
    [map, fixed, price],
  );
  const [taken, setTaken] = useState(() => new Set(unavailable));
  const [count, setCount] = useState(() => fixed ?? Math.min(max, startCount || initial.length || 2));
  const [mode, setMode] = useState<Mode>('together');
  const [picked, setPicked] = useState<string[]>(() =>
    initial.length
      ? initial
      : (wishOptions(p, new Set(unavailable), fixed ?? Math.min(max, 2), priceOf)[0]?.seats ?? []),
  );
  const [zoomed, setZoomed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const options = useMemo(() => wishOptions(p, taken, count, priceOf), [p, taken, count, priceOf]);
  const key = sameSeatsKey(picked);
  const chosenWish = options.find((o) => sameSeatsKey(o.seats) === key)?.wish;
  const ready = picked.length === count;
  const lines = describeSeats(p, picked, t);
  const apart = ready && picked.length > 1 && !together(p, picked);

  // others take seats meanwhile: refreshed while the map is open; a lost seat leaves the choice
  useEffect(() => {
    if (!refresh) return;
    const timer = setInterval(async () => {
      const now = await refresh();
      if (!now) return;
      const next = new Set(now);
      setTaken(next);
      setPicked((ids) => ids.filter((id) => !next.has(id)));
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const changeCount = (n: number) => {
    setCount(n);
    setError(undefined);
    // the group stays where it is, a seat more or less (only with nothing chosen yet, the best seats)
    setPicked(
      !picked.length
        ? (wishOptions(p, taken, n, priceOf)[0]?.seats ?? [])
        : mode === 'together'
          ? resizeBlock(p, taken, n, picked)
          : picked.slice(0, n),
    );
  };

  /** A seat tapped: the group placed around it, or (one by one) the seat taken or let go. */
  const tapSeat = (id: string) => {
    if (taken.has(id)) return;
    setError(undefined);
    if (mode === 'together') {
      const ids = blockAround(p, taken, count, id);
      if (ids.length) setPicked(ids);
      else setError(fill(t.noBlock, { count: String(count) }));
      return;
    }
    setPicked((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < count ? [...ids, id] : [...ids.slice(1), id],
    );
  };

  /** A point of the overview (tapped or dragged over): the nearest block there. */
  const pointAt = (x: number, y: number) => {
    if (mode !== 'together') return;
    const ids = nearestBlock(p, taken, count, x, y);
    if (ids.length) setPicked(ids);
  };

  const next = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(undefined);
    const r = await onNext(picked).catch(() => ({ error: t.gone, taken: [] as string[] }));
    setBusy(false);
    if (!r?.error) return;
    setError(r.error);
    if (r.taken?.length) {
      const next = new Set([...taken, ...r.taken]);
      setTaken(next);
      setPicked(
        mode === 'together'
          ? (wishOptions(p, next, count, priceOf)[0]?.seats ?? [])
          : picked.filter((id) => !next.has(id)),
      );
    }
  };

  const ui = useUi();
  const categoryOf = (id: string) => p.byId.get(id)?.category;
  const pricedNow = offer && picked.length ? priceFor(offer, picked.map(categoryOf)) : null;
  const total = formatHuf(
    pricedNow ? pricedNow.total : picked.reduce((sum, id) => sum + seatPrice(map, p.byId.get(id), price), 0),
  );
  const note = pricedNow ? discountNote(pricedNow, (d) => fill(ui.checkout.discount, d)) : '';
  // no prices: new seats for paid tickets, or a free show
  const priced = fixed === undefined && price > 0;
  const summary = (
    <div aria-live="polite" className="flex flex-col gap-1">
      <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted">{t.chosen}</span>
      {lines.length ? (
        <SeatLines p={p} ids={picked} price={priced ? price : undefined} />
      ) : (
        <span className="text-[15px] text-ink2">{picked.length ? '' : t.none}</span>
      )}
      {apart && <span className="text-[13px] text-rust-dark">{t.apart}</span>}
    </div>
  );
  const nextButton = (
    <button
      type="button"
      onClick={next}
      disabled={!ready || busy}
      className="btn btn-lg btn-primary w-full justify-center disabled:cursor-not-allowed disabled:opacity-50"
    >
      {nextLabel ?? t.next}
      <ArrowRight />
    </button>
  );

  return (
    <div className="grid items-start gap-6 pb-36 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10 lg:pb-0">
      {/* the choices: first on a phone, beside the map on a wide screen */}
      <div className="flex flex-col gap-5 rounded-3xl border border-line bg-paper p-5 lg:sticky lg:top-28 lg:order-last lg:p-8">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-[28px] leading-tight">{t.heading}</h2>
          {about.map((l) => (
            <span key={l} className="text-[15px] font-semibold text-ink2">
              {l}
            </span>
          ))}
        </div>
        {fixed === undefined && (
          <CountStepper count={count} max={max} label={t.count} tooMany={tooMany} onChange={changeCount} />
        )}
        {options.length > 0 && (
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 p-0 text-[15px] font-semibold">{t.wishes}</legend>
            <div role="radiogroup" className="flex flex-wrap gap-2">
              {options.map((o) => {
                const on = o.wish === chosenWish;
                return (
                  // biome-ignore lint/a11y/useSemanticElements: a chip that also re-applies when chosen again
                  <button
                    key={o.wish}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setError(undefined);
                      setPicked(o.seats);
                    }}
                    className={`min-h-[44px] rounded-full border-[1.5px] border-teal px-4 text-[15px] font-semibold ${
                      on ? 'bg-teal text-cream' : 'bg-white text-teal'
                    }`}
                  >
                    {on ? '✓ ' : ''}
                    {t[WISH_TEXT[o.wish]]}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        <div role="radiogroup" aria-label={t.hint} className="hidden gap-1 rounded-full bg-sand p-1 lg:flex">
          {(['together', 'single'] as const).map((m) => (
            // biome-ignore lint/a11y/useSemanticElements: a segmented switch
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={`min-h-[40px] flex-1 rounded-full text-[14px] font-semibold ${
                mode === m ? 'bg-paper text-ink shadow-sm' : 'text-ink2'
              }`}
            >
              {m === 'together' ? t.together : t.single}
            </button>
          ))}
        </div>
        <StageView p={p} seats={picked} texts={t} />
        <div className="hidden flex-col gap-4 lg:flex">
          {summary}
          {priced && (
            <div className="flex items-baseline justify-between gap-3 border-t border-line pt-4">
              <span className="text-[16px] font-semibold">{ui.checkout.due}</span>
              <span className="flex flex-col items-end gap-1.5">
                <span className="font-display text-[32px] leading-none">{total}</span>
                {note && <span className="text-[13px] font-semibold leading-none text-teal">{note}</span>}
              </span>
            </div>
          )}
          {error && <p className="text-[14px] font-semibold text-rust-dark">{error}</p>}
          {nextButton}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-3xl border border-line bg-white p-3 lg:p-5">
        <div className="flex items-center justify-between gap-3 pl-1">
          <Legend
            theme={theme}
            categories={priced ? map.categories : undefined}
            plain={priced && map.seats.some((s) => !s.category) ? price : undefined}
          />
          {/* one toggle; on a phone the zoom is a full-screen layer with its own "Kész" */}
          <button
            type="button"
            aria-pressed={zoomed}
            onClick={() => setZoomed((z) => !z)}
            className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border-[1.5px] border-teal px-4 text-[14px] font-semibold ${
              zoomed ? 'bg-teal text-cream' : 'bg-white text-teal'
            }`}
          >
            <MagnifierIcon out={zoomed} />
            {zoomed ? t.zoomOut : t.zoom}
          </button>
        </div>
        <p className="m-0 pl-1 text-[13px] font-semibold text-ink2">{zoomed ? t.zoomHint : t.hint}</p>
        {zoomed ? (
          <ZoomView
            p={p}
            theme={theme}
            taken={taken}
            picked={picked}
            onSeat={tapSeat}
            onClose={() => setZoomed(false)}
            footer={
              <div className="flex items-center justify-between gap-3 lg:hidden">
                <span className="min-w-0 text-[15px] font-semibold leading-snug">{lines[0] ?? t.none}</span>
                {priced && (
                  <span className="flex flex-col items-end gap-1">
                    <span className="font-display text-[24px] leading-none">{total}</span>
                    {note && <span className="text-[12px] font-semibold leading-none text-teal">{note}</span>}
                  </span>
                )}
              </div>
            }
          />
        ) : (
          <Overview p={p} theme={theme} taken={taken} picked={picked} mode={mode} onPoint={pointAt} onSeat={tapSeat} />
        )}
      </div>

      {/* a phone: the choice and the way on stay at the bottom of the screen */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-3 rounded-t-[20px] border-t border-line bg-paper px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgba(16,41,44,0.12)] lg:hidden">
        <div className="flex items-baseline justify-between gap-3">
          <span aria-live="polite" className="min-w-0 text-[15px] font-semibold leading-snug">
            {error || lines.join(' · ') || t.none}
          </span>
          {priced && (
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className="whitespace-nowrap font-display text-[26px] leading-none">{total}</span>
              {note && <span className="text-[12px] font-semibold leading-none text-teal">{note}</span>}
            </span>
          )}
        </div>
        {nextButton}
      </div>
    </div>
  );
}

const seatFill = (
  theme: SeatTheme,
  s: PlacedSeat,
  taken: Set<string>,
  mine: Set<string>,
  categories: SeatMap['categories'],
) => {
  if (mine.has(s.id)) return { fill: theme.selected, stroke: 'none', text: theme.selectedText };
  if (taken.has(s.id)) return { fill: theme.taken, stroke: 'none', text: theme.takenText };
  const c = s.category ? categories?.find((x) => x.id === s.category) : undefined;
  return { fill: c?.color ?? theme.free, stroke: c?.outline ?? theme.freeOutline, text: theme.freeText };
};

/** The whole hall: tap or drag to move the group (or, one by one, tap a seat). */
function Overview({
  p,
  theme,
  taken,
  picked,
  mode,
  onPoint,
  onSeat,
}: {
  p: PreparedMap;
  theme: SeatTheme;
  taken: Set<string>;
  picked: string[];
  mode: Mode;
  onPoint: (x: number, y: number) => void;
  onSeat: (id: string) => void;
}) {
  const { seating: t } = useUi();
  const svg = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState(false);
  const size = p.map.seatSize ?? 22;
  const mine = new Set(picked);
  const group = p.seats.filter((s) => mine.has(s.id));
  const tags = selectionTags(p, picked, t);

  const toMap = (e: PointerEvent) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: pt.x, y: pt.y };
  };
  const seatAt = (x: number, y: number) =>
    p.seats.find((s) => Math.abs(s.cx - x) <= size / 2 + 2 && Math.abs(s.cy - y) <= size / 2 + 2);

  return (
    <svg
      ref={svg}
      role="img"
      aria-label={t.map}
      viewBox={`0 0 ${p.map.width} ${p.map.height}`}
      className={`mx-auto block h-auto max-h-[75vh] w-full touch-none select-none ${mode === 'together' ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-pointer'}`}
      onPointerDown={(e) => {
        const pt = toMap(e);
        if (!pt) return;
        if (mode === 'single') {
          const s = seatAt(pt.x, pt.y);
          if (s) onSeat(s.id);
          return;
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        onPoint(pt.x, pt.y);
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        const pt = toMap(e);
        if (pt) onPoint(pt.x, pt.y);
      }}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
    >
      <Shapes p={p} theme={theme} />
      {p.seats.map((s) => {
        const c = seatFill(theme, s, taken, mine, p.map.categories);
        return (
          <rect
            key={s.id}
            x={s.x}
            y={s.y}
            width={size}
            height={size}
            rx={6}
            fill={c.fill}
            stroke={c.stroke}
            strokeWidth={1.5}
          />
        );
      })}
      {mode === 'together' && group.length > 0 && together(p, picked) && (
        <rect
          x={Math.min(...group.map((s) => s.x)) - 6}
          y={Math.min(...group.map((s) => s.y)) - 6}
          width={Math.max(...group.map((s) => s.x)) - Math.min(...group.map((s) => s.x)) + size + 12}
          height={size + 12}
          rx={11}
          fill="none"
          stroke={theme.selected}
          strokeWidth={3}
        />
      )}
      {tags.map((tag) => (
        <g key={tag.text} pointerEvents="none">
          <rect x={tag.x} y={tag.y} width={tag.w} height={TAG_H} rx={TAG_H / 2} fill={theme.selected} />
          <text
            x={tag.x + tag.w / 2}
            y={tag.y + TAG_H / 2}
            dominantBaseline="central"
            textAnchor="middle"
            fontSize={TAG_FONT}
            fontWeight={700}
            fill={theme.selectedText}
          >
            {tag.text}
          </text>
        </g>
      ))}
    </svg>
  );
}

const TAG_H = 30;
const TAG_FONT = 17;

/**
 * The orange tags over the overview: per row of chosen seats, "3. sor, 1–2. szék", above the seats
 * (below them when there is no room), kept inside the drawing.
 */
function selectionTags(p: PreparedMap, picked: string[], t: { tagSeat: string; tagRow: string }) {
  const size = p.map.seatSize ?? 22;
  const rows = new Map<string, PlacedSeat[]>();
  for (const s of inOrder(p, picked))
    rows.set(`${s.section}|${s.row}`, [...(rows.get(`${s.section}|${s.row}`) ?? []), s]);
  return [...rows.values()].map((seats) => {
    const text =
      describeSeats(
        p,
        seats.map((s) => s.id),
        { seat: t.tagSeat, row: t.tagRow },
      )[0] ?? '';
    const w = Math.round(text.length * TAG_FONT * 0.56 + 24);
    const x0 = Math.min(...seats.map((s) => s.x));
    const x1 = Math.max(...seats.map((s) => s.x)) + size;
    const top = Math.min(...seats.map((s) => s.y));
    const above = top - TAG_H - 12;
    return {
      text,
      w,
      x: Math.max(0, Math.min(p.map.width - w, (x0 + x1) / 2 - w / 2)),
      y: above >= 0 ? above : top + size + 12,
    };
  });
}

/** Drawn shapes at most this tall (map units): a stage is a band at the front of its area, not a block. */
const SHAPE_MAX_H = 44;
const slim = (s: SeatShape): SeatShape =>
  s.h <= SHAPE_MAX_H ? s : { ...s, y: s.y + s.h - SHAPE_MAX_H, h: SHAPE_MAX_H };

/** The stage, entrances and free labels of the drawing. */
function Shapes({ p, theme, scale = 1, dx = 0 }: { p: PreparedMap; theme: SeatTheme; scale?: number; dx?: number }) {
  const { seating: t } = useUi();
  return (
    <>
      {(p.map.shapes ?? []).map(slim).map((s) => (
        <g key={`${s.kind}-${s.x}-${s.y}`}>
          <rect
            x={s.x * scale + dx}
            y={s.y * scale}
            width={s.w * scale}
            height={s.h * scale}
            rx={s.kind === 'stage' ? 14 : 6}
            fill={s.kind === 'stage' ? theme.stage : theme.unavailableStripe}
          />
          <text
            x={(s.x + s.w / 2) * scale + dx}
            y={(s.y + s.h / 2) * scale}
            dominantBaseline="central"
            textAnchor="middle"
            fontSize={Math.min(15, s.h * 0.5) * scale}
            fontWeight={600}
            letterSpacing="0.14em"
            fill={s.kind === 'stage' ? theme.stageText : theme.takenText}
          >
            {(s.kind === 'stage' ? t.stage : (s.label ?? '')).toUpperCase()}
          </text>
        </g>
      ))}
      {(p.map.labels ?? []).map((l) => (
        <text
          key={`${l.text}-${l.x}-${l.y}`}
          x={l.x * scale + dx}
          y={l.y * scale}
          fontSize={13 * scale}
          fontWeight={600}
          fill={theme.freeOutline}
          dominantBaseline="hanging"
        >
          {l.text}
        </text>
      ))}
    </>
  );
}

/**
 * The seats at button size: the map scrolls (a finger natively, a mouse by dragging), a tap places
 * the group. Row numbers stay at the left edge, the section in view is named, a mini map shows where.
 * Keyboard: one Tab stop, arrows move between seats, Enter / Space choose.
 */
function ZoomView({
  p,
  theme,
  taken,
  picked,
  onSeat,
  onClose,
  footer,
}: {
  p: PreparedMap;
  theme: SeatTheme;
  taken: Set<string>;
  picked: string[];
  onSeat: (id: string) => void;
  onClose: () => void;
  footer: React.ReactNode;
}) {
  const { seating: t } = useUi();
  const box = useRef<HTMLDivElement>(null);
  const pan = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const [view, setView] = useState({ left: 0, top: 0, w: 1, h: 1 });
  const [focus, setFocus] = useState<string | null>(null);
  const size = p.map.seatSize ?? 22;
  const z = ZOOM_SEAT / size;
  const sx = (x: number) => Math.round(x * z) + GUTTER;
  const sy = (y: number) => Math.round(y * z) + 12;
  const mine = new Set(picked);
  const first = p.seats.find((s) => mine.has(s.id));

  // opens on the chosen seats
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when opened
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const g = p.seats.filter((s) => mine.has(s.id));
    if (g.length) {
      const mid = (Math.min(...g.map((s) => s.cx)) + Math.max(...g.map((s) => s.cx))) / 2;
      el.scrollLeft = sx(mid) - el.clientWidth / 2;
      el.scrollTop = sy(g[0]?.cy ?? 0) - el.clientHeight / 2;
    }
    const sync = () => setView({ left: el.scrollLeft, top: el.scrollTop, w: el.clientWidth, h: el.clientHeight });
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    // the phone's full-screen layer: the page under it doesn't scroll, Escape closes it
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      ro.disconnect();
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // the seats chosen anew (a wish, the count) and out of sight: the view moves to them
  const pickedKey = picked.join('|');
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a new choice only
  useEffect(() => {
    const el = box.current;
    const g = p.seats.filter((s) => mine.has(s.id));
    if (!el || !g.length) return;
    const x0 = sx(Math.min(...g.map((s) => s.x)));
    const x1 = sx(Math.max(...g.map((s) => s.x)) + size);
    const y0 = sy(Math.min(...g.map((s) => s.y)));
    const y1 = sy(Math.max(...g.map((s) => s.y)) + size);
    const seen =
      x0 >= el.scrollLeft &&
      x1 <= el.scrollLeft + el.clientWidth &&
      y0 >= el.scrollTop &&
      y1 <= el.scrollTop + el.clientHeight;
    if (seen) return;
    el.scrollTo({
      left: (x0 + x1) / 2 - el.clientWidth / 2,
      top: (y0 + y1) / 2 - el.clientHeight / 2,
      behavior: 'smooth',
    });
  }, [pickedKey]);

  // rows by height: pinned numbers
  const rows = useMemo(() => {
    const byY = new Map<number, { y: number; label: string }>();
    for (const s of p.seats) if (!byY.has(Math.round(s.y))) byY.set(Math.round(s.y), { y: s.y, label: s.row });
    return [...byY.values()];
  }, [p]);
  const sections = useMemo(
    () =>
      p.map.sections.map((sec) => {
        const ss = p.seats.filter((s) => s.section === sec.id);
        return {
          name: sec.name,
          x0: Math.min(...ss.map((s) => s.x)),
          x1: Math.max(...ss.map((s) => s.x)) + size,
          y0: Math.min(...ss.map((s) => s.y)),
          y1: Math.max(...ss.map((s) => s.y)) + size,
        };
      }),
    [p, size],
  );
  // the mini map's blocks: each section, split into its price categories' bands (rows in a row)
  const blocks = useMemo(() => {
    const color = (id?: string) => p.map.categories?.find((c) => c.id === id)?.color ?? theme.free;
    return p.map.sections.flatMap((sec) => {
      const rows = new Map<string, typeof p.seats>();
      for (const s of p.seats.filter((x) => x.section === sec.id)) rows.set(s.row, [...(rows.get(s.row) ?? []), s]);
      const bands: { key: string; fill: string; seats: typeof p.seats }[] = [];
      for (const row of [...rows.values()].sort((a, b) => (a[0]?.y ?? 0) - (b[0]?.y ?? 0))) {
        const fill = color(row[0]?.category);
        const last = bands[bands.length - 1];
        if (last && last.fill === fill) last.seats.push(...row);
        else bands.push({ key: `${sec.id}-${row[0]?.row}`, fill, seats: [...row] });
      }
      return bands.map((b) => ({
        key: b.key,
        fill: b.fill,
        x0: Math.min(...b.seats.map((s) => s.x)),
        x1: Math.max(...b.seats.map((s) => s.x)) + size,
        y0: Math.min(...b.seats.map((s) => s.y)),
        y1: Math.max(...b.seats.map((s) => s.y)) + size,
      }));
    });
  }, [p, size, theme.free]);
  const cx = (view.left + view.w / 2 - GUTTER) / z;
  const cy = (view.top + view.h / 2 - 12) / z;
  const here = sections.reduce(
    (best, s) => {
      const d = Math.max(s.x0 - cx, 0, cx - s.x1) + Math.max(s.y0 - cy, 0, cy - s.y1);
      return d < best.d ? { d, name: s.name } : best;
    },
    { d: Number.POSITIVE_INFINITY, name: '' },
  ).name;

  // keyboard: the seat nearest in the arrow's direction
  const move = (from: PlacedSeat, dir: string) => {
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[dir] ?? [0, 0];
    let best: PlacedSeat | null = null;
    let d = Number.POSITIVE_INFINITY;
    for (const s of p.seats) {
      const ex = s.cx - from.cx;
      const ey = s.cy - from.cy;
      if ((dx && Math.sign(ex) !== dx) || (dy && Math.sign(ey) !== dy)) continue;
      const along = dx ? Math.abs(ex) : Math.abs(ey);
      const across = dx ? Math.abs(ey) : Math.abs(ex);
      const dd = along + across * 3;
      if (dd < d) {
        d = dd;
        best = s;
      }
    }
    return best;
  };
  const tabStop = focus ?? first?.id ?? p.seats.find((s) => !taken.has(s.id))?.id;

  const MINI = 96;
  const m = MINI / p.map.width;

  return (
    <div className="fixed inset-0 z-50 flex flex-col gap-3 bg-cream p-3 lg:static lg:z-auto lg:bg-transparent lg:p-0">
      <div className="flex items-center justify-between gap-3 lg:hidden">
        <span className="text-[13px] font-semibold text-ink2">{t.zoomHint}</span>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] shrink-0 rounded-full bg-teal px-5 text-[15px] font-semibold text-cream"
        >
          {t.zoomDone}
        </button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-[#fbf8f2] lg:h-[560px] lg:flex-none">
        <div
          ref={box}
          className="absolute inset-0 cursor-grab overflow-auto overscroll-contain"
          onScroll={(e) => {
            // read now: the event's target is gone by the time the updater runs
            const { scrollLeft: left, scrollTop: top } = e.currentTarget;
            setView((v) => ({ ...v, left, top }));
          }}
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse') return;
            pan.current = {
              x: e.clientX,
              y: e.clientY,
              left: e.currentTarget.scrollLeft,
              top: e.currentTarget.scrollTop,
              moved: false,
            };
          }}
          onPointerMove={(e) => {
            const pp = pan.current;
            if (!pp) return;
            const dx = e.clientX - pp.x;
            const dy = e.clientY - pp.y;
            if (!pp.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
            pp.moved = true;
            e.currentTarget.scrollLeft = pp.left - dx;
            e.currentTarget.scrollTop = pp.top - dy;
          }}
          onPointerUp={() => {
            const moved = pan.current?.moved;
            pan.current = null;
            if (moved) {
              // the click after a drag isn't a tap
              const stop = (ev: Event) => ev.stopPropagation();
              window.addEventListener('click', stop, { capture: true, once: true });
              setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
            }
          }}
        >
          <div className="relative" style={{ width: sx(p.map.width) + 12, height: sy(p.map.height) + 12 }}>
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0"
              width={sx(p.map.width) + 12}
              height={sy(p.map.height) + 12}
            >
              <g transform="translate(0 12)">
                <Shapes p={p} theme={theme} scale={z} dx={GUTTER} />
              </g>
            </svg>
            {sections.map((s) => (
              <span
                key={s.name}
                aria-hidden="true"
                className="absolute whitespace-nowrap text-[13px] font-semibold text-teal"
                style={{ left: sx(s.x0), top: sy(s.y0) - 20 }}
              >
                {s.name}
              </span>
            ))}
            {p.seats.map((s) => {
              const off = taken.has(s.id);
              const on = mine.has(s.id);
              const c = seatFill(theme, s, taken, mine, p.map.categories);
              return (
                <button
                  key={s.id}
                  type="button"
                  tabIndex={s.id === tabStop ? 0 : -1}
                  aria-label={`${seatLabel(s, t)}, ${on ? t.mine : off ? t.taken : t.free}`}
                  aria-pressed={on}
                  aria-disabled={off}
                  onFocus={() => setFocus(s.id)}
                  onKeyDown={(e) => {
                    const to = move(s, e.key);
                    if (!to) return;
                    e.preventDefault();
                    setFocus(to.id);
                    (box.current?.querySelector(`[data-seat="${CSS.escape(to.id)}"]`) as HTMLElement | null)?.focus();
                  }}
                  data-seat={s.id}
                  onClick={() => !off && onSeat(s.id)}
                  className={`absolute flex items-center justify-center rounded-[9px_9px_6px_6px] text-[12px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
                    off ? 'cursor-not-allowed' : 'cursor-pointer hover:ring-2 hover:ring-offset-1'
                  }`}
                  style={{
                    left: sx(s.x),
                    top: sy(s.y),
                    width: ZOOM_SEAT,
                    height: ZOOM_SEAT,
                    background: c.fill,
                    border: c.stroke === 'none' ? 0 : `1.5px solid ${c.stroke}`,
                    color: c.text,
                    ['--tw-ring-color' as string]: theme.hover,
                  }}
                >
                  {s.seat}
                </button>
              );
            })}
          </div>
        </div>
        {/* pinned: the row numbers at the left edge */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-[30px] overflow-hidden"
          style={{ background: 'linear-gradient(90deg, rgba(251,248,242,0.97) 70%, rgba(251,248,242,0))' }}
        >
          {rows.map((r) => {
            const top = sy(r.y) - view.top;
            if (top < -ZOOM_SEAT || top > view.h) return null;
            const active = first && Math.round(first.y) === Math.round(r.y);
            return (
              <span
                key={r.y}
                className={`absolute left-0 flex w-6 items-center justify-center text-[12px] font-bold ${active ? 'text-rust-dark' : 'text-ink2'}`}
                style={{ top, height: ZOOM_SEAT }}
              >
                {r.label}
              </span>
            );
          })}
        </div>
        {here && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-9 top-2 rounded-full bg-ink/85 px-2.5 py-1 text-[12px] font-semibold text-cream"
          >
            {here}
          </span>
        )}
        {/* the mini map: where the view is, where the group is */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 right-2 rounded-lg bg-white/95 shadow-[0_2px_10px_rgba(16,41,44,0.18)]"
          style={{ width: MINI, height: Math.round(p.map.height * m) }}
        >
          {(p.map.shapes ?? [])
            .filter((s) => s.kind === 'stage')
            .map((s) => (
              <span
                key={`${s.x}-${s.y}`}
                className="absolute rounded-b-md"
                style={{
                  left: s.x * m,
                  top: s.y * m,
                  width: s.w * m,
                  height: Math.max(3, s.h * m),
                  background: theme.stage,
                }}
              />
            ))}
          {blocks.map((b) => (
            <span
              key={b.key}
              className="absolute rounded-[2px]"
              style={{
                left: b.x0 * m,
                top: b.y0 * m,
                width: Math.max(2, (b.x1 - b.x0) * m),
                height: Math.max(2, (b.y1 - b.y0) * m),
                background: b.fill,
              }}
            />
          ))}
          {/* every chosen seat (one by one, they may be far apart; side by side they make a short bar) */}
          {p.seats
            .filter((s) => mine.has(s.id))
            .map((s) => (
              <span
                key={s.id}
                className="absolute h-1.5 w-1.5 rounded-full"
                style={{ left: s.cx * m - 3, top: s.cy * m - 3, background: theme.selected }}
              />
            ))}
          <span
            className="absolute rounded-[3px] border-[1.5px]"
            style={{
              borderColor: theme.hover,
              left: Math.max(0, ((view.left - GUTTER) / z) * m),
              top: Math.max(0, ((view.top - 12) / z) * m),
              width: Math.min(MINI, (view.w / z) * m),
              height: (view.h / z) * m,
            }}
          />
        </div>
      </div>
      {footer}
    </div>
  );
}

function Legend({
  theme,
  categories = [],
  plain,
}: {
  theme: SeatTheme;
  /** Price categories: each with its color and price instead of the one "free". */
  categories?: SeatMap['categories'];
  /** With categories: the price of the seats in none. */
  plain?: number;
}) {
  const { seating: t } = useUi();
  const priceOf = (n: number | undefined) => (n === undefined ? '' : ` · ${formatHuf(n)}`);
  const item = (label: string, style: React.CSSProperties) => (
    <span className="flex items-center gap-1.5">
      <span className="h-3.5 w-3.5 rounded" style={style} />
      {label}
    </span>
  );
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 px-1 text-[13px] text-ink2">
      {categories.length
        ? categories.map((c) => (
            <span key={c.id} className="contents">
              {item(`${c.name}${priceOf(c.price)}`, {
                background: c.color ?? theme.free,
                border: `1.5px solid ${c.outline ?? theme.freeOutline}`,
              })}
            </span>
          ))
        : null}
      {(!categories.length || plain !== undefined) &&
        item(`${t.free}${priceOf(plain)}`, { background: theme.free, border: `1.5px solid ${theme.freeOutline}` })}
      {item(t.mine, { background: theme.selected })}
      {item(t.taken, { background: theme.taken })}
    </div>
  );
}

function MagnifierIcon({ out = false }: { out?: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d={out ? 'M20 20l-3.5-3.5M8 11h6' : 'M20 20l-3.5-3.5M11 8v6M8 11h6'} />
    </svg>
  );
}
