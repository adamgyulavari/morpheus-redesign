'use client';

import { useUi } from '@/components/UiStrings';
import { formatHuf } from '@/lib/format';
import { describeSeatRows, type PreparedMap, seatPrice } from '@/lib/seating';

/**
 * The chosen seats, a line per row ("Földszint bal oldal, 3. sor, 1–2. szék"), each with its
 * tickets' price beside it ("2 × 5 900 Ft"; seats in price categories). No `price`: no prices
 * (a free show, new seats for paid tickets).
 */
export default function SeatLines({
  p,
  ids,
  price,
  size = 16,
}: {
  p: PreparedMap;
  ids: readonly string[];
  price?: number;
  size?: 15 | 16;
}) {
  const { seating: t } = useUi();
  return describeSeatRows(p, ids, t).map(({ text, seats }) => {
    // a row's seats are one category; should they not be, each price on its own
    const byPrice = new Map<number, number>();
    for (const s of seats) {
      const each = seatPrice(p.map, s, price ?? 0);
      byPrice.set(each, (byPrice.get(each) ?? 0) + 1);
    }
    return (
      <span key={text} className="flex items-baseline justify-between gap-3">
        <span className={`font-semibold leading-snug ${size === 15 ? 'text-[15px]' : 'text-[16px]'}`}>{text}</span>
        {price !== undefined && price > 0 && (
          <span className="shrink-0 whitespace-nowrap text-[14px] text-ink2">
            {[...byPrice].map(([each, n]) => `${n} × ${formatHuf(each)}`).join(', ')}
          </span>
        )}
      </span>
    );
  });
}
