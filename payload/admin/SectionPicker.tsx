'use client';

import { useDocumentInfo, useField, useFormFields } from '@payloadcms/ui';
import type { JSONFieldClientProps } from 'payload';
import { useEffect, useState } from 'react';

import type { SeatMap } from '@/lib/seating/types';

/**
 * A price category's area: which parts of the hall (Földszint bal oldal, Erkély közép…), ticked
 * from the show's seat map — or its venue's: before its first save as seated, or when the venue was
 * changed in the form (the save takes the new venue's map). None: all of them.
 * Inline styles: the admin has none of the site's CSS.
 */
export function SectionPicker({ path, field }: JSONFieldClientProps) {
  const { value, setValue } = useField<string[] | null>({ path });
  const own = useFormFields(([fields]) => fields['booking.seatMap']?.value as SeatMap | null | undefined);
  const venue = useFormFields(([fields]) => fields.venue?.value as number | { id: number } | null | undefined);
  const venueId = typeof venue === 'object' ? venue?.id : venue;
  const saved = useDocumentInfo().initialData?.venue as number | { id: number } | null | undefined;
  const savedId = typeof saved === 'object' ? saved?.id : saved;
  // the show's own map, unless another venue was chosen meanwhile
  const ownMap = own?.sections && venueId === savedId ? own : null;
  // the venue's map, with the venue it is of (another venue chosen: not shown until its own is in)
  const [loaded, setLoaded] = useState<{ venue: number; map: SeatMap | null } | null>(null);
  const fromVenue = loaded && loaded.venue === venueId ? loaded.map : null;

  useEffect(() => {
    if (ownMap || !venueId) return;
    let live = true;
    fetch(`/api/venues/${venueId}?depth=0`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => live && setLoaded({ venue: venueId, map: (v?.seatMap as SeatMap | null) ?? null }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [ownMap, venueId]);

  const sections = (ownMap ?? fromVenue)?.sections ?? [];
  const chosen = new Set(Array.isArray(value) ? value : []);
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    // in the map's order; ones not on this map (yet) are kept — the save says if they are wrong
    const known = sections.map((s) => s.id);
    setValue([...known.filter((x) => next.has(x)), ...[...next].filter((x) => !known.includes(x))]);
  };

  return (
    <div className="field-type" style={{ marginBottom: 12 }}>
      <span className="field-label" style={{ display: 'block', marginBottom: 6 }}>
        {typeof field?.label === 'string' ? field.label : 'Részek'}
      </span>
      {sections.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px' }}>
          {sections.map((s) => (
            <label key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={chosen.has(s.id)} onChange={() => toggle(s.id)} />
              {s.name}
            </label>
          ))}
        </div>
      ) : (
        <span style={{ color: 'var(--theme-elevation-500)' }}>A helyszínnek még nincs nézőtere.</span>
      )}
      <div className="field-description" style={{ marginTop: 6 }}>
        Egyik sem bejelölve: az összes rész.
      </div>
    </div>
  );
}
