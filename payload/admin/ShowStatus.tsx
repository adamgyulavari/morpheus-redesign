'use client';

/**
 * A date that isn't on the site, or can't be booked yet, says so loudly — at the top of its form
 * (following the form as it is edited) and in the Előadások list. A new date starts that way
 * (Foglalható is ticked on purpose), as does a copy (Elrejtve).
 */
import { useFormFields } from '@payloadcms/ui';
import type { DefaultCellComponentProps } from 'payload';

type State = 'hidden' | 'closed' | 'open' | 'external';

const LOOK: Record<State, { text: string; long: string; color: string; background: string } | null> = {
  hidden: {
    text: 'Rejtett',
    long: 'Ez az időpont nem látszik a weboldalon (Elrejtve). Ha kész, kapcsold ki az Elrejtvét.',
    color: '#7a1f12',
    background: '#fbe3dc',
  },
  closed: {
    text: 'Nem foglalható',
    long: 'A jegyvásárlás még nincs megnyitva: az időpont látszik, de nem foglalható. Ha minden rendben (ár, helyek, ültetés), kapcsold be a Saját foglalás → Foglalható jelölőt.',
    color: '#6b4a00',
    background: '#fdf0c8',
  },
  open: { text: 'Foglalható', long: '', color: '#1f5a2c', background: '#dff1e1' },
  external: null,
};

const stateOf = (hidden: unknown, mode: unknown, open: unknown): State =>
  hidden ? 'hidden' : mode !== 'internal' ? 'external' : open ? 'open' : 'closed';

function Badge({ state }: { state: State }) {
  const look = LOOK[state];
  if (!look) return null;
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 10px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 700,
        color: look.color,
        background: look.background,
        whiteSpace: 'nowrap',
      }}
    >
      {look.text}
    </span>
  );
}

/** The list's Állapot column. */
export function ShowStatusCell({ rowData }: DefaultCellComponentProps) {
  return <Badge state={stateOf(rowData.hidden, rowData.bookingMode, rowData.booking?.open)} />;
}

/** The form's banner (nothing while the date is visible and bookable, or booked elsewhere). */
export function ShowStatusBanner() {
  const hidden = useFormFields(([fields]) => fields.hidden?.value);
  const mode = useFormFields(([fields]) => fields.bookingMode?.value);
  const open = useFormFields(([fields]) => fields['booking.open']?.value);
  const state = stateOf(hidden, mode, open);
  const look = LOOK[state];
  if (!look || state === 'open') return null;
  return (
    <div
      role="status"
      style={{
        margin: '0 0 16px',
        padding: '12px 16px',
        borderRadius: 8,
        border: `2px solid ${look.color}`,
        background: look.background,
        color: look.color,
        fontWeight: 600,
      }}
    >
      <strong style={{ textTransform: 'uppercase', letterSpacing: '0.08em', marginRight: 8 }}>{look.text}</strong>
      {look.long}
    </div>
  );
}
