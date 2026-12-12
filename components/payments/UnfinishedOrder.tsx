'use client';

/**
 * Back on a show's checkout with an order for it not yet paid (perhaps paid, the answer not here
 * yet): nothing is given up unasked. "Már fizettem" opens the order's page (it keeps asking the
 * provider, and confirms when the money arrives; it can be paid from there too). "Módosítani
 * szeretném" gives the order up and starts again — on a seated show, on the map with its seats.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useUi } from '@/components/UiStrings';
import { fill } from '@/lib/format';
import { dropUnfinishedAction } from '@/lib/payments/seat-actions';

export type UnfinishedView = {
  href: string;
  seats: number;
  lines: string[];
  seatIds: string[];
  /** Bought with another show: its title (changing the order gives that up too). */
  also?: string;
};

export default function UnfinishedOrder({
  code,
  order,
  onChanged,
}: {
  code: string;
  order: UnfinishedView;
  /** After it is given up (seated: the map opens); otherwise the page reloads without it. */
  onChanged?: () => Promise<void> | void;
}) {
  const { showBooking: t } = useUi();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4 rounded-3xl border border-line bg-paper p-6 lg:p-10">
      <h2 className="font-display text-[28px] leading-tight">{t.unfinishedTitle}</h2>
      <p className="text-[16px] text-ink2">{fill(t.unfinishedText, { count: String(order.seats) })}</p>
      {order.lines.length > 0 && (
        <div className="flex flex-col gap-1 rounded-2xl bg-sand/60 px-4 py-3">
          {order.lines.map((l) => (
            <span key={l} className="text-[15px] font-semibold leading-snug">
              {l}
            </span>
          ))}
        </div>
      )}
      {order.also && <p className="text-[15px] text-ink2">{fill(t.pairChangeNote, { title: order.also })}</p>}
      <div className="flex flex-wrap gap-3">
        <a href={order.href} className="btn btn-lg btn-primary">
          {t.unfinishedPaid}
        </a>
        <button
          type="button"
          disabled={busy}
          className="btn btn-lg btn-outline"
          onClick={async () => {
            setBusy(true);
            await dropUnfinishedAction(code);
            if (onChanged) await onChanged();
            else router.refresh();
            setBusy(false);
          }}
        >
          {t.unfinishedChange}
        </button>
      </div>
    </div>
  );
}
