import { notFound } from 'next/navigation';

import AccountShell from '@/components/account/AccountShell';
import { accountMetadata } from '@/components/account/meta';
import AlreadyHave from '@/components/payments/AlreadyHave';
import CheckoutForm from '@/components/payments/CheckoutForm';
import CheckoutNotice from '@/components/payments/CheckoutNotice';
import CheckoutSummary from '@/components/payments/CheckoutSummary';
import UnfinishedOrder from '@/components/payments/UnfinishedOrder';
import { ticketText } from '@/components/ShowButton';
import SeatedCheckout from '@/components/seating/SeatedCheckout';
import { showState } from '@/lib/applications/rules';
import { seatingOf, seatState } from '@/lib/applications/seats';
import {
  maxPerBookingOf,
  ownTicketCount,
  seatsTaken,
  showByCode,
  showFacts,
  showInfo,
  ticketPrice,
} from '@/lib/applications/shows';
import { getCurrentUser, payloadClient } from '@/lib/auth';
import { getUi } from '@/lib/data';
import { showDateLine } from '@/lib/dates';
import { fill } from '@/lib/format';
import { showCheckoutAction } from '@/lib/payments/actions';
import { showCheckoutPath } from '@/lib/payments/links';
import { checkoutMe } from '@/lib/payments/me';
import { resultUrl } from '@/lib/payments/orders';
import { showOffer, showPair } from '@/lib/payments/prices';
import { paymentProvider } from '@/lib/payments/providers';
import { billingSettings } from '@/lib/payments/settings';
import { unfinishedOrder } from '@/lib/payments/unfinished';
import { venuePlace, venuePlaceLines } from '@/lib/venues';

/** The seats left show only below this many. */
const FEW_SEATS = 10;

// per visitor and per moment (seats, holds), never cached
export const dynamic = 'force-dynamic';

export const generateMetadata = async () => accountMetadata((await getUi()).showBooking.title);

type Props = { params: Promise<{ code: string }> };

/** /fizetes/eloadas/<code>: tickets for a show booked on the site — your details, how many, payment. */
export default async function ShowCheckoutPage({ params }: Props) {
  const payload = await payloadClient();
  const s = await showByCode(payload, (await params).code);
  const production = s && typeof s.production === 'object' ? s.production : null;
  if (!s || !production) notFound();
  const ui = await getUi();
  const back = { href: `/repertoar/${production.slug}`, label: ui.showBooking.back };
  const [viewer, billing, taken] = await Promise.all([
    getCurrentUser(),
    billingSettings(payload),
    seatsTaken(payload, [s.id]),
  ]);
  const state = showState(showFacts(s, taken.get(s.id) ?? 0), new Date());
  const price = ticketPrice(s);
  // the show bought together with it ("Mindkét előadásra kérek jegyet"), if any
  const pair = price > 0 ? await showPair(payload, s, viewer, new Date(), { email: viewer?.email }) : null;
  const offer = price > 0 ? await showOffer(payload, s, viewer, new Date(), pair?.show) : undefined;
  // at most: the show's limit per booking, or fewer when fewer are left (and the line saying which)
  const limit = maxPerBookingOf(s, billing.showDefaults.maxPerBooking);
  const left = state.state === 'open' ? state.left : 0;
  const max = Math.min(left, limit);
  const tooMany =
    left < limit ? fill(ui.signupRules.seatsLeft, { count: left }) : fill(ui.signupRules.seatsRange, { max: limit });
  const venue = typeof s.venue === 'object' ? s.venue : null;
  const pairInfo = pair && showInfo(pair.show);
  const pairMax = pair && Math.min(max, pair.left, pair.limit);
  const loginHref = `/belepes?vissza=${encodeURIComponent(showCheckoutPath(s.code ?? ''))}`;
  // a seated show: the map and the seats taken; back with an order not yet paid, that is offered first
  const seating = seatingOf(s);
  const seats = seating ? await seatState(payload, s) : null;
  const found = price > 0 ? await unfinishedOrder(payload, s, viewer) : null;
  // tickets bought before: more may be bought (friends come along) — only a warning
  const have = viewer ? (await ownTicketCount(payload, s.id, viewer.id)) > 0 : false;
  const unfinished = found && {
    // "Már fizettem": the order page, watching for the payment (as back from the provider)
    href: `${resultUrl(found.token)}&vissza=1&figyel=1`,
    seats: found.seats,
    lines: found.lines,
    seatIds: found.seatIds,
    also: found.also,
  };

  return (
    <AccountShell eyebrow={ui.showBooking.title} heading={`*${production.title}*`} wide>
      {have && <AlreadyHave text={ui.showBooking.alreadyHave} link={ui.common.account} />}
      {!billing.online && price > 0 ? (
        <CheckoutNotice text={ui.checkout.paused} back={back} />
      ) : state.state === 'full' ? (
        <CheckoutNotice text={ui.sessions.full} back={back} />
      ) : state.state === 'closed' || (price === 0 && !seating) ? (
        // a free show is booked from its button (no checkout) — a seated one here, on its map
        <CheckoutNotice text={ui.showBooking.closed} back={back} />
      ) : seating && seats ? (
        <SeatedCheckout
          code={s.code ?? ''}
          map={seating.map}
          unavailable={seats.unavailable}
          unfinished={unfinished}
          max={max}
          tooMany={tooMany}
          price={price}
          offer={offer}
          title={showDateLine(String(s.date).slice(0, 10), s.time)}
          lines={venue ? venuePlaceLines(venue) : []}
          action={showCheckoutAction}
          loginHref={loginHref}
          provider={paymentProvider().brand}
          policy={[ui.showBooking.noRefund]}
          me={checkoutMe(viewer)}
          free={price === 0 ? { title: production.title, badge: ui.showBooking.free } : undefined}
        />
      ) : unfinished ? (
        <UnfinishedOrder code={s.code ?? ''} order={unfinished} />
      ) : (
        <CheckoutForm
          kind="show"
          action={showCheckoutAction}
          hidden={{ eloadas: s.code ?? '' }}
          price={price}
          offer={offer}
          pair={
            pair && pairInfo && pairMax !== null
              ? {
                  code: pair.show.code ?? '',
                  badge: fill(ui.showBooking.pairBadge, { percent: pair.percent }),
                  label: ui.showBooking.pairSwitch,
                  about: [
                    fill(ui.showBooking.pairWith, { title: pairInfo.title }),
                    [
                      pairInfo.when,
                      venue && pairInfo.place === venuePlace(venue) ? ui.showBooking.pairSamePlace : pairInfo.place,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  ],
                  seatsNote: ui.showBooking.pairSeats,
                  titles: [production.title, pairInfo.title],
                  lineText: ui.showBooking.pairLine,
                  max: pairMax,
                  tooMany:
                    pairMax < Math.min(limit, pair.limit)
                      ? fill(ui.signupRules.seatsLeft, { count: pairMax })
                      : fill(ui.signupRules.seatsRange, { max: pairMax }),
                }
              : undefined
          }
          perSeat={{
            max,
            tooMany,
            label: ui.showBooking.seats,
            loginAfter: ui.showBooking.checkoutLoginAfter,
          }}
          loginHref={loginHref}
          provider={paymentProvider().brand}
          summary={
            <CheckoutSummary
              title={showDateLine(String(s.date).slice(0, 10), s.time)}
              lines={venue ? venuePlaceLines(venue) : []}
              meta={[
                ticketText(price, ui),
                state.left < FEW_SEATS ? fill(ui.sessions.left, { count: String(state.left) }) : '',
              ]
                .filter(Boolean)
                .join(' · ')}
              note={seating ? undefined : ui.showBooking.generalSeating}
            />
          }
          policy={[ui.showBooking.noRefund]}
          me={checkoutMe(viewer)}
        />
      )}
    </AccountShell>
  );
}
