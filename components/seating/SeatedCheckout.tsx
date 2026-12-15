'use client';

/**
 * A seated show's checkout: first the seats (checked on "Tovább", not held), then the usual
 * checkout form with them — or, for a free show, the sign-up form. The order claims the seats when
 * it is placed; if some went meanwhile, back to the map with the taken ones marked. The form stays
 * mounted (hidden) while the map is open, so the details typed in are kept. Back with an order not
 * yet paid: first the offer to go on with it.
 */
import { type ComponentProps, useCallback, useId, useMemo, useState } from 'react';

import CheckoutForm from '@/components/payments/CheckoutForm';
import CheckoutSummary from '@/components/payments/CheckoutSummary';
import UnfinishedOrder, { type UnfinishedView } from '@/components/payments/UnfinishedOrder';
import { SignupForm } from '@/components/signup/SignupDialog';
import { useUi } from '@/components/UiStrings';
import type { CheckoutState } from '@/lib/payments/actions';
import { checkSeatsAction, seatStateAction } from '@/lib/payments/seat-actions';
import type { PriceOffer } from '@/lib/pricing/offer';
import { describeSeats, prepare, type SeatMap, seatPrice } from '@/lib/seating';

import SeatPicker from './SeatPicker';

type FormProps = ComponentProps<typeof CheckoutForm>;

type Props = {
  code: string;
  map: SeatMap;
  unavailable: string[];
  max: number;
  /** Under the count when more was typed than `max`. */
  tooMany: string;
  price: number;
  /** The ticket with its coupons (a discount from some number of tickets). */
  offer?: PriceOffer;
  /** The order card's heading and lines (date, venue). */
  title: string;
  lines: string[];
  /** A free show: booked with the sign-up form (no payment); its heading and the "free" badge. */
  free?: { title: string; badge: string };
  /** The person's order for this show, not yet paid: offered first. */
  unfinished?: UnfinishedView | null;
} & Pick<FormProps, 'action' | 'loginHref' | 'provider' | 'policy' | 'me'>;

const top = () => window.scrollTo({ top: 0 });

export default function SeatedCheckout({
  code,
  map,
  unavailable,
  max,
  tooMany,
  price,
  offer,
  title,
  lines,
  free,
  unfinished,
  action,
  ...form
}: Props) {
  const { seating: t } = useUi();
  const titleId = useId();
  const p = useMemo(() => prepare(map), [map]);
  const [step, setStep] = useState<'resume' | 'map' | 'form'>(unfinished ? 'resume' : 'map');
  /** The seats chosen (the form's); the map opens on them when going back. */
  const [seats, setSeats] = useState<string[]>([]);
  const [taken, setTaken] = useState(unavailable);
  /** A fresh map after the taken seats changed (it starts from `taken`). */
  const [mapKey, setMapKey] = useState(0);
  const [lost, setLost] = useState<string>();
  const [booked, setBooked] = useState(false);
  // the seats at their prices (a price category's, or the show's)
  const total = seats.reduce((sum, id) => sum + seatPrice(map, p.byId.get(id), price), 0);

  const next = async (ids: string[]) => {
    const r = await checkSeatsAction(code, ids);
    if (!r.ok) return { error: r.error, taken: r.taken };
    setSeats(ids);
    setLost(undefined);
    setStep('form');
    top();
    return undefined;
  };

  /** Some seats went while the details were filled in: the map again, the taken ones marked. */
  const backToMap = useCallback(
    async (message?: string) => {
      const now = await seatStateAction(code);
      if (now) setTaken(now.unavailable);
      setLost(message);
      setMapKey((k) => k + 1);
      setStep('map');
      top();
    },
    [code],
  );

  const checkout = async (prev: CheckoutState, data: FormData) => {
    const r = await action(prev, data);
    if (!r.seatsGone) return r;
    await backToMap(r.error);
    // the form keeps the details, not the message (it is shown above the map)
    return { ...r, error: undefined };
  };

  const refresh = useCallback(async () => (await seatStateAction(code))?.unavailable ?? null, [code]);

  const chosen = (
    <div className="flex flex-col gap-1 rounded-2xl bg-sand/60 px-4 py-3">
      {describeSeats(p, seats, t).map((l) => (
        <span key={l} className="text-[15px] font-semibold leading-snug">
          {l}
        </span>
      ))}
      {!booked && (
        <button
          type="button"
          onClick={() => {
            setStep('map');
            top();
          }}
          className="link self-start text-[14px] font-semibold text-teal"
        >
          {t.change}
        </button>
      )}
    </div>
  );

  return (
    <>
      {step === 'resume' && unfinished && (
        <UnfinishedOrder
          code={code}
          order={unfinished}
          onChanged={async () => {
            // given up: its seats are free again, the map opens on them
            setSeats(unfinished.seatIds);
            await backToMap();
          }}
        />
      )}
      {step === 'map' && (
        <div className="flex flex-col gap-4">
          {lost && <p className="rounded-2xl bg-rust/10 px-4 py-3 text-[15px] font-semibold text-rust-dark">{lost}</p>}
          <SeatPicker
            key={mapKey}
            map={map}
            unavailable={taken}
            initial={seats.filter((id) => !taken.includes(id))}
            startCount={seats.length || undefined}
            max={max}
            tooMany={tooMany}
            price={price}
            offer={offer}
            onNext={next}
            refresh={refresh}
            about={[title, ...lines]}
          />
        </div>
      )}
      {/* mounted from the first "Tovább" on, hidden on the map: what was typed in stays */}
      {seats.length > 0 && (
        <div hidden={step !== 'form'}>
          {free ? (
            <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
              {chosen}
              <SignupForm
                inline
                titleId={titleId}
                seatIds={seats}
                onDone={() => setBooked(true)}
                onSeatsGone={backToMap}
                target={{
                  kind: 'show',
                  title: free.title,
                  details: [title, ...lines],
                  price: free.badge,
                  showCode: code,
                }}
              />
            </div>
          ) : (
            <CheckoutForm
              {...form}
              action={checkout}
              kind="show"
              hidden={{ eloadas: code, jegyek: String(seats.length), helyek: seats.join(',') }}
              price={total}
              offer={offer && { ...offer, seats: seats.map((id) => p.byId.get(id)?.category) }}
              summary={
                <div className="flex flex-col gap-3">
                  <CheckoutSummary title={title} lines={lines} />
                  {chosen}
                </div>
              }
            />
          )}
        </div>
      )}
    </>
  );
}
