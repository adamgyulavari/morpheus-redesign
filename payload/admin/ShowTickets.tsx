'use client';

/**
 * /admin/jegyek/<show id>: one show booked on the site — who has how many tickets (bought, free,
 * tiszteletjegy), each ticket linking to its page (/jegy/<code>, where staff let it in), and
 * Tiszteletjegy in the side panel. The admin's edit form of a booking is behind its "…" menu.
 */
import { type FormEvent, useCallback, useEffect, useMemo, useState, useTransition } from 'react';

import {
  blockSeatsAction,
  giveComplimentaryAction,
  showTicketsData,
  unblockSeatsAction,
} from '@/lib/applications/admin-actions';
import s from './admin.module.css';
import SeatMapAdmin, { type SeatKind } from './SeatMapAdmin';

type Show = NonNullable<Awaited<ReturnType<typeof showTicketsData>>>;
type Booking = Show['bookings'][number];

/** A booking's seats on the map, by its kind. */
const SEAT_KIND: Record<Booking['state'], SeatKind> = {
  free: 'free-booking',
  paid: 'paid',
  waiting: 'waiting',
  complimentary: 'complimentary',
};

const STATE: Record<Booking['state'], string> = {
  free: 'Ingyenes',
  paid: 'Fizetve',
  waiting: 'Fizetésre vár',
  complimentary: 'Tiszteletjegy',
};

export default function ShowTickets({ showId }: { showId: number }) {
  const [show, setShow] = useState<Show | null | undefined>(undefined);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, start] = useTransition();
  /** Seats picked on the map (free ones to block or give, or blocked ones to let go). */
  const [picked, setPicked] = useState<string[]>([]);
  /** The booking shown on the map (its seats lit, its row marked). */
  const [focus, setFocus] = useState<number | null>(null);

  const load = useCallback(() => showTicketsData(showId).then(setShow), [showId]);
  useEffect(() => {
    load();
  }, [load]);
  // an open "…" menu closes on a click anywhere else
  useEffect(() => {
    const closeMenus = (event: MouseEvent) => {
      for (const menu of document.querySelectorAll<HTMLDetailsElement>(`details.${s.menu}[open]`))
        if (!menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener('click', closeMenus);
    return () => document.removeEventListener('click', closeMenus);
  }, []);

  // the map's view of the bookings: each taken seat's kind and who has it
  const seatView = useMemo(() => {
    const kinds: Record<string, SeatKind> = {};
    const who: Record<string, string> = {};
    if (!show?.seating) return { kinds, who };
    const byId = new Map(show.bookings.map((b) => [b.id, b]));
    for (const b of show.seating.blocked)
      for (const id of b.seats) {
        kinds[id] = 'blocked';
        who[id] = `Zárolt${b.note ? `: ${b.note}` : ''}`;
      }
    for (const [seat, owner] of Object.entries(show.seating.owners)) {
      const booking = byId.get(owner);
      if (!booking) continue;
      kinds[seat] = SEAT_KIND[booking.state];
      who[seat] = `${booking.name} (${STATE[booking.state]})`;
    }
    return { kinds, who };
  }, [show]);

  if (show === undefined) return <p className={s.muted}>Betöltés…</p>;
  if (show === null) return <p className={s.muted}>Ez az előadás nem a weboldalon foglalható.</p>;
  const seatsLeft = Math.max(0, show.seats - show.taken);
  const seating = show.seating;
  const pickKind = picked.length ? (seatView.kinds[picked[0] as string] ?? 'free') : null;
  const lit = focus && seating ? Object.keys(seating.owners).filter((id) => seating.owners[id] === focus) : [];

  const run = (work: () => Promise<{ ok: true; message?: string } | { ok: false; reason: string }>) =>
    start(async () => {
      const result = await work();
      setToast(result.ok ? { text: result.message ?? 'Kész.' } : { text: result.reason, error: true });
      if (result.ok) setPicked([]);
      await load();
    });
  const block = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const note = String(new FormData(e.currentTarget).get('note') ?? '');
    run(() => blockSeatsAction(show.id, picked, note));
  };
  const showBooking = (seat: string) => {
    const owner = seating?.owners[seat];
    if (!owner) return;
    setFocus(owner);
    document.getElementById(`booking-${owner}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const give = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = new FormData(form);
    const value = (key: string) => String(fields.get(key) ?? '').trim();
    const guest = {
      lastName: value('lastName'),
      firstName: value('firstName'),
      email: value('email'),
      phone: value('phone'),
    };
    start(async () => {
      const result = await giveComplimentaryAction(
        show.id,
        guest,
        Number(value('seats')),
        seating ? picked : undefined,
      );
      setToast(result.ok ? { text: result.message ?? 'Kész.' } : { text: result.reason, error: true });
      if (result.ok) {
        form.reset();
        setPicked([]);
      }
      await load();
    });
  };

  return (
    <div className={s.admin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <p className={s.muted} style={{ margin: 0 }}>
        {show.when} · {show.place} · {show.price ? `${show.priceText} / jegy` : 'ingyenes'}
        {show.hidden && ' · elrejtve'} · <a href={`/admin/collections/shows/${show.id}`}>az előadás adatai</a>
      </p>
      {toast && (
        <p className={toast.error ? s.error : s.notice} role="status">
          {toast.text}
        </p>
      )}
      <div className={s.layout}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          {seating && (
            <div className={s.panel}>
              <h2 className={s.panelTitle}>Nézőtér</h2>
              <SeatMapAdmin
                map={seating.map}
                texts={seating.texts}
                kinds={seatView.kinds}
                who={seatView.who}
                picked={picked}
                lit={lit}
                onPick={(ids) => {
                  setPicked(ids);
                  setFocus(null);
                }}
                onBooking={showBooking}
              />
              {pickKind === 'free' && (
                <form onSubmit={block} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end' }}>
                  <label className={s.field} style={{ flex: '1 1 220px' }}>
                    Megjegyzés (nem kötelező)
                    <input name="note" placeholder="pl. technikai pult, kamera" />
                  </label>
                  <button type="submit" className={s.btn} disabled={pending}>
                    Zárolás (nem eladható)
                  </button>
                  <button type="button" className={s.btn} onClick={() => setPicked([])}>
                    Kijelölés törlése
                  </button>
                </form>
              )}
              {pickKind === 'blocked' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className={`${s.btn} ${s.primary}`}
                    disabled={pending}
                    onClick={() => run(() => unblockSeatsAction(show.id, picked))}
                  >
                    Feloldás (újra eladható)
                  </button>
                  <button type="button" className={s.btn} onClick={() => setPicked([])}>
                    Kijelölés törlése
                  </button>
                </div>
              )}
            </div>
          )}
          <div className={s.panel}>
            <strong>
              {show.taken} / {show.seats} jegy{show.arrived ? ` · ${show.arrived} beengedve` : ''}
            </strong>
            {show.bookings.length === 0 ? (
              <p className={s.muted}>Még nincs foglalás.</p>
            ) : (
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Név</th>
                    <th>Elérhetőség</th>
                    <th>Jegyek</th>
                    <th>Állapot</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {show.bookings.map((booking) => (
                    <tr
                      key={booking.id}
                      id={`booking-${booking.id}`}
                      style={focus === booking.id ? { background: 'var(--theme-elevation-100)' } : undefined}
                    >
                      <td>{booking.name}</td>
                      <td>
                        {booking.email}
                        <div className={s.muted}>{booking.phone}</div>
                      </td>
                      <td>
                        {booking.tickets.length
                          ? booking.tickets.map((ticket, index) => (
                              <div key={ticket.href}>
                                <a href={ticket.href}>
                                  {index + 1}. jegy{ticket.used ? ' ✓' : ''}
                                </a>
                                {ticket.seatText && <span className={s.muted}> · {ticket.seatText}</span>}
                              </div>
                            ))
                          : `${booking.seats} hely, jegykód nélkül`}
                        {booking.missing > 0 && (
                          <div className={s.error} style={{ margin: '4px 0 0', padding: '2px 6px' }}>
                            {booking.missing} jegy hely nélkül (késve fizetett): a vevő választ a fiókjában
                          </div>
                        )}
                        {seating && booking.state !== 'waiting' && booking.tickets.some((t) => t.seat) && (
                          <button
                            type="button"
                            className={s.btn}
                            style={{ marginTop: 4, padding: '2px 10px', fontSize: 12 }}
                            onClick={() => {
                              setFocus(focus === booking.id ? null : booking.id);
                              setPicked([]);
                            }}
                          >
                            {focus === booking.id ? 'Rajz: vissza' : 'Rajzon'}
                          </button>
                        )}
                      </td>
                      <td>{STATE[booking.state]}</td>
                      <td style={{ textAlign: 'right' }}>
                        <details className={s.menu}>
                          <summary aria-label={`További: ${booking.name}`}>…</summary>
                          <div className={s.menuItems}>
                            <a href={`/admin/collections/applications/${booking.id}`}>Szerkesztés (admin űrlap)</a>
                            {booking.orderId && <a href={`/admin/collections/orders/${booking.orderId}`}>Rendelés</a>}
                          </div>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className={s.muted} style={{ margin: 0 }}>
              A jegyre kattintva a jegy oldala nyílik meg: ott engeded be a bejáratnál (✓: már bent van).
            </p>
          </div>
        </div>

        <div className={s.side}>
          <form className={`${s.panel} ${s.form}`} onSubmit={give}>
            <h2 className={s.panelTitle}>Tiszteletjegy</h2>
            <label className={s.field}>
              Vezetéknév
              <input name="lastName" required />
            </label>
            <label className={s.field}>
              Keresztnév
              <input name="firstName" required />
            </label>
            <label className={s.field}>
              E-mail
              <input name="email" type="email" required />
            </label>
            <label className={s.field}>
              Telefon (nem kötelező)
              <input name="phone" />
            </label>
            {seating ? (
              <p style={{ margin: 0 }}>
                <strong>Székek:</strong>{' '}
                {pickKind === 'free' ? `a rajzon kijelölt ${picked.length}` : 'jelöld ki a szabad székeket a rajzon'}
                <input type="hidden" name="seats" value={picked.length} />
              </p>
            ) : (
              <label className={s.field}>
                Jegyek
                <input name="seats" type="number" min={1} max={seatsLeft} defaultValue={1} required />
              </label>
            )}
            <p className={s.muted} style={{ margin: 0 }}>
              {seatsLeft} szabad hely. A jegyek QR-kóddal, belépési linkkel mennek ki e-mailben; ha nincs még fiókja,
              létrehozzuk.
            </p>
            <button
              type="submit"
              className={`${s.btn} ${s.primary}`}
              disabled={pending || seatsLeft === 0 || show.started || (Boolean(seating) && pickKind !== 'free')}
            >
              Kiadás és küldés
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
