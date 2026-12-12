'use client';

/**
 * How many (tickets): − [number] +. The number may be typed in too (a big group); a number out of
 * range is kept while typing and set to the nearest allowed one when the field is left, with
 * `tooMany` saying why. Arrow keys step by one. `name`: the count is sent with the form under it.
 */
import { type ReactNode, useId, useState } from 'react';

const clamp = (n: number, max: number) => Math.min(Math.max(1, max), Math.max(1, n));

export default function CountStepper({
  count,
  max,
  label,
  tooMany,
  name,
  onChange,
}: {
  count: number;
  max: number;
  label: ReactNode;
  /** Under the field when more was typed than `max` (e.g. "Egyszerre 1–30 jegyet foglalhatsz."). */
  tooMany: string;
  name?: string;
  onChange: (n: number) => void;
}) {
  const id = useId();
  /** What is in the field while it is being typed in (null: it shows `count`). */
  const [draft, setDraft] = useState<string | null>(null);
  /** More was typed than allowed (said until the count is changed again). */
  const [capped, setCapped] = useState(false);
  const over = capped || (draft !== null && Number(draft) > max);

  const set = (n: number) => {
    setDraft(null);
    setCapped(n > max);
    onChange(clamp(n, max));
  };
  const btn =
    'h-11 w-11 shrink-0 rounded-full border-[1.5px] border-teal bg-white text-[22px] font-semibold leading-none text-teal disabled:opacity-40';

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[15px] font-semibold">
          {label}
        </label>
        <div className="flex items-center gap-1">
          <button type="button" className={btn} disabled={count <= 1} onClick={() => set(count - 1)} aria-label="−1">
            −
          </button>
          <input
            id={id}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-describedby={over ? `${id}-max` : undefined}
            className="h-11 w-14 rounded-xl border-[1.5px] border-line bg-white text-center text-[18px] font-bold focus:border-teal"
            value={draft ?? String(count)}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 4);
              setDraft(v);
              setCapped(false);
              const n = Number(v);
              // a number in range counts at once (the price follows); others wait for the blur
              if (v && n >= 1 && n <= max) onChange(n);
            }}
            onBlur={() => set(draft === null || !draft ? count : Number(draft))}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                set(count + (e.key === 'ArrowUp' ? 1 : -1));
              } else if (e.key === 'Enter') {
                // the field's own Enter would send the form with the typed, unchecked number
                e.preventDefault();
                set(draft === null || !draft ? count : Number(draft));
              }
            }}
          />
          <button type="button" className={btn} disabled={count >= max} onClick={() => set(count + 1)} aria-label="+1">
            +
          </button>
        </div>
      </div>
      {over && (
        <p id={`${id}-max`} role="status" className="text-right text-[13px] font-semibold text-rust-dark">
          {tooMany}
        </p>
      )}
      {name && <input type="hidden" name={name} value={count} />}
    </div>
  );
}
