import type { ReactNode } from 'react';

/** The top of the checkout's right card: what you pay for (the date first), a small line, and a note. */
export default function CheckoutSummary({
  title,
  lines = [],
  meta,
  note,
}: {
  title: string;
  lines?: string[];
  meta?: ReactNode;
  /** e.g. how the seats go at a show without numbered seats */
  note?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <h2 className="font-display text-[28px] leading-tight">{title}</h2>
      {lines.map((l) => (
        <p key={l} className="text-[16px] text-ink2">
          {l}
        </p>
      ))}
      {meta && <p className="text-[13px] text-muted">{meta}</p>}
      {note && <p className="mt-1 text-[14px] leading-snug text-ink2">{note}</p>}
    </div>
  );
}
