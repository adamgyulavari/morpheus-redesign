'use client';

/**
 * The checkout form, in two columns: on the left who (logged in, or name / e-mail / phone as in
 * the sign-up forms) and the billing details; on the right the order, the price (or a choice of
 * payment options), the terms and the pay button. Prices are the server's; the form only sends
 * which option.
 */
import Link from 'next/link';
import { type ReactNode, useActionState, useId, useState } from 'react';

import { Card } from '@/components/account/Card';
import BillingFields from '@/components/forms/BillingFields';
import Checkbox from '@/components/forms/Checkbox';
import CountStepper from '@/components/forms/CountStepper';
import { RequiredMarks } from '@/components/forms/Field';
import Honeypot from '@/components/forms/Honeypot';
import Notice from '@/components/forms/Notice';
import { HaveAccount, PersonFields } from '@/components/forms/PersonFields';
import Submit from '@/components/forms/Submit';
import { LockIcon } from '@/components/icons';
import { tagged } from '@/components/tagged';
import { useUi } from '@/components/UiStrings';
import type { ApplicationKind } from '@/lib/applications/labels';
import { needsPhone } from '@/lib/applications/rules';
import { fill, formatHuf } from '@/lib/format';
import type { CheckoutState } from '@/lib/payments/actions';
import type { CheckoutMe } from '@/lib/payments/me';
import type { PaymentProvider } from '@/lib/payments/types';
import { discountNote, type PriceOffer, priceFor, type Tickets } from '@/lib/pricing/offer';

/** A way to pay (a kezdő course's price option): what is due now, of the total. */
export type PayOption = { id: string; label: string; due: number; total: number; parts: number; note?: string };

type Props = {
  /** What is bought: a Nyitott Műhely date, a kezdő course or show tickets (whether a phone is needed). */
  kind: ApplicationKind;
  action: (state: CheckoutState, form: FormData) => Promise<CheckoutState>;
  /** What is being bought (the date's or group's public code…): sent back as is. */
  hidden: Record<string, string>;
  /** A fixed price, or a choice of options. */
  price?: number;
  /** Tickets: `price` is one ticket's, the person picks how many (sent as `jegyek`); `loginAfter`: the "Van már fiókod?" line's end. */
  perSeat?: { max: number; label: string; loginAfter: string; tooMany: string };
  options?: PayOption[];
  /** A lower price for this person (a student's Nyitott Műhely): the full price crossed out, and why. */
  discount?: { listPrice: number; note: string };
  /** Tickets: priced here for the count shown (its coupons, e.g. from 10 tickets); `seats`: the seats chosen on the map (their price categories). */
  offer?: PriceOffer & { seats?: Tickets };
  /** Tickets: another show may be bought with it ("Mindkét előadásra kérek jegyet", sent as `mindketto`). */
  pair?: ShowPair;
  defaultOption?: string;
  loginHref: string;
  /** The order: when (the card's heading), where, the places note (server-rendered). */
  summary: ReactNode;
  /** The cancellation rules in plain words (from the settings). */
  policy: string[];
  /** The payment provider as shown ("Biztonságos fizetés: <logo>"). */
  provider: PaymentProvider['brand'];
  me: CheckoutMe;
};

/** The switch's texts and the count allowed with both (the page's). */
export type ShowPair = {
  /** The other show's code: sent as `mindketto` (the server books that one or none). */
  code: string;
  badge: string;
  label: string;
  /** The other show: its title, then when (and where, if not the same place). */
  about: string[];
  seatsNote: string;
  /** The two shows' titles, for the lines over the price. */
  titles: [string, string];
  lineText: string;
  max: number;
  tooMany: string;
};

const heading = 'font-display text-[28px] leading-tight';

export default function CheckoutForm({
  kind,
  action: submit,
  hidden,
  price = 0,
  perSeat,
  options,
  discount: fixedDiscount,
  offer,
  pair,
  defaultOption,
  loginHref,
  summary,
  policy,
  provider,
  me,
}: Props) {
  const [state, action] = useActionState<CheckoutState, FormData>(submit, {});
  const [optionId, setOptionId] = useState(state.values?.opcio ?? defaultOption ?? options?.[0]?.id ?? '');
  const chosen = options?.find((o) => o.id === optionId);
  const [seats, setSeats] = useState(Number(state.values?.jegyek) || 1);
  const [both, setBoth] = useState(Boolean(pair) && Boolean(state.values?.mindketto));
  const counting = perSeat && (both && pair ? { ...perSeat, max: pair.max, tooMany: pair.tooMany } : perSeat);
  const priced = offer ? priceFor(offer, perSeat ? seats : (offer.seats ?? 1), both) : null;
  const due = options ? (chosen?.due ?? 0) : priced ? priced.total : price * (perSeat ? seats : 1);
  const v = (name: string) => state.values?.[name];
  const { checkout: t, profile, common, showBooking } = useUi();
  // the tickets' own price (its coupons) when there is one, else the page's fixed discount
  const ticketDiscount = priced?.discounts.length
    ? { listPrice: priced.list, note: discountNote(priced, (d) => fill(t.discount, d)) }
    : undefined;
  const discount = priced ? ticketDiscount : fixedDiscount;
  const turn = (on: boolean) => {
    setBoth(on);
    // fewer tickets may be left for the other show
    if (on && pair && seats > pair.max) setSeats(Math.max(1, pair.max));
  };
  const link = (href: string) => (chunk: string) => (
    <Link href={href} className="link font-semibold text-ink" target="_blank">
      {chunk}
    </Link>
  );

  return (
    <RequiredMarks>
      <form action={action} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-10">
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Honeypot />

        <div className="flex flex-col gap-6">
          <Card>
            <h2 className={heading}>{t.details}</h2>
            <PersonFields
              me={me}
              value={v}
              phoneRequired={needsPhone(kind)}
              guestNote={
                <HaveAccount
                  href={loginHref}
                  after={perSeat?.loginAfter ?? t.loginAfter}
                  className="text-[15px] leading-relaxed text-ink2"
                />
              }
            />
          </Card>

          <Card>
            <h2 className={heading}>{profile.billing}</h2>
            <p className="text-[15px] text-ink2">{t.billingIntro}</p>
            <BillingFields value={(key) => v(key === 'name' ? 'billingName' : key) ?? me?.billing[key]} />
          </Card>
        </div>

        {/* stays in view while the (longer, logged-out) form on the left scrolls; clear of the sticky header */}
        <Card className="lg:sticky lg:top-28">
          {/* the provider's banner (its terms: visible without scrolling): above the order on a wide
              screen, under the pay button on a phone (where the order comes after the form) */}
          {provider.banner && (
            <ProviderBanner
              banner={provider.banner}
              label={t.secure}
              className="-mt-1 hidden justify-between border-b border-line pb-4 lg:flex"
            />
          )}
          {summary}
          {options && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-[15px] font-semibold">{t.payMode}</legend>
              {options.map((o) => (
                <label
                  key={o.id}
                  className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line px-4 py-3 has-[:checked]:border-teal has-[:checked]:bg-teal/5"
                >
                  <input
                    type="radio"
                    name="opcio"
                    value={o.id}
                    checked={optionId === o.id}
                    onChange={() => setOptionId(o.id)}
                    className="mt-1 h-4 w-4 shrink-0 accent-teal"
                  />
                  <span className="flex flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline justify-between gap-3 text-[15px] font-semibold">
                      {o.label}
                      <span className="whitespace-nowrap">{formatHuf(o.total)}</span>
                    </span>
                    {(o.note || o.parts > 1) && (
                      <span className="text-[13px] text-muted">
                        {o.parts > 1 ? fill(t.installments, { parts: o.parts, amount: formatHuf(o.due) }) : o.note}
                      </span>
                    )}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {pair && <PairSwitch pair={pair} on={both} onChange={turn} />}
          {both && pair && <input type="hidden" name="mindketto" value={pair.code} />}
          {counting && (
            <CountStepper
              count={seats}
              max={counting.max}
              label={
                both && pair ? (
                  <span className="flex flex-col">
                    {counting.label}
                    <span className="text-[13px] font-normal text-muted">{pair.seatsNote}</span>
                  </span>
                ) : (
                  counting.label
                )
              }
              tooMany={counting.tooMany}
              name="jegyek"
              onChange={setSeats}
            />
          )}
          {both && pair && priced && (
            // what the two shows cost, then the discounts
            <div className="flex flex-col gap-2 text-[15px]">
              {priced.lines.map((l, i) => (
                <div key={l.label} className="flex justify-between gap-3">
                  <span>{fill(pair.lineText, { title: pair.titles[i] ?? l.label, count: l.quantity })}</span>
                  <span className="whitespace-nowrap">{formatHuf(l.gross)}</span>
                </div>
              ))}
              {priced.discounts.map((d) => (
                <div key={d.coupon} className="flex justify-between gap-3 font-semibold text-teal">
                  <span>
                    {d.label} −{d.percent}%
                  </span>
                  <span className="whitespace-nowrap">−{formatHuf(d.amount)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between gap-4 border-y border-line py-4">
            <span className="text-[16px] font-semibold leading-none">
              {chosen && chosen.parts > 1 ? t.dueNow : t.due}
            </span>
            <span className="flex flex-col items-end gap-1.5">
              {discount && <s className="text-[15px] leading-none text-muted">{formatHuf(discount.listPrice)}</s>}
              <span className="font-display text-[32px] leading-none">{formatHuf(due)}</span>
              {discount && !both && (
                <span className="text-[13px] font-semibold leading-none text-teal">{discount.note}</span>
              )}
            </span>
          </div>
          <ul className="flex list-disc flex-col gap-1.5 pl-4 text-[13px] leading-snug text-muted">
            {policy.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <Checkbox name="terms">
            {tagged(t.terms, { terms: link('/aszf/'), cancel: link('/aszf/#lemondasi-feltetelek') })}
          </Checkbox>
          <Notice error={state.error} />
          {/* a show: an order of theirs not yet paid — changing it is a deliberate choice */}
          {state.unfinished && (
            <label className="flex items-start gap-3 rounded-2xl bg-sand/60 px-4 py-3 text-[15px] font-semibold">
              <input type="checkbox" name="csere" className="mt-1 h-5 w-5 accent-teal" />
              <span>
                {showBooking.unfinishedChange}
                <span className="block font-normal text-ink2">{showBooking.unfinishedChangeNote}</span>
                {state.unfinishedAlso && (
                  <span className="block font-normal text-ink2">
                    {fill(showBooking.pairChangeNote, { title: state.unfinishedAlso })}
                  </span>
                )}
              </span>
            </label>
          )}
          <Submit block>{due > 0 ? fill(t.pay, { amount: formatHuf(due) }) : common.signup}</Submit>
          {provider.banner && (
            <ProviderBanner banner={provider.banner} label={t.secure} className="flex justify-center lg:hidden" />
          )}
          {!provider.banner && (
            <p className="flex flex-wrap items-baseline justify-center gap-x-2 gap-y-1 text-[13px] leading-none text-muted">
              <LockIcon className="relative top-[2px] block h-3.5 w-3.5 shrink-0" />
              <span>{t.secure}</span>
              {provider.logo ? (
                // biome-ignore lint/performance/noImgElement: a tiny SVG wordmark; next/image adds nothing
                <img src={provider.logo} alt={provider.name} className="block h-[13px] w-auto" />
              ) : (
                <span className="font-semibold text-ink2">{provider.name}</span>
              )}
            </p>
          )}
        </Card>
      </form>
    </RequiredMarks>
  );
}

function ProviderBanner({
  banner,
  label,
  className,
}: {
  banner: NonNullable<PaymentProvider['brand']['banner']>;
  label: string;
  className: string;
}) {
  return (
    <div className={`flex-wrap items-center gap-x-4 gap-y-2.5 ${className}`}>
      <p className="flex items-center gap-2 text-[13px] leading-none text-muted">
        <LockIcon className="block h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </p>
      {/* biome-ignore lint/performance/noImgElement: the provider's own SVG, shown as given */}
      <img src={banner.light} alt={banner.alt} className="block h-auto w-[190px]" />
    </div>
  );
}

/** "Mindkét előadásra kérek jegyet": the other show, its discount, a switch. */
function PairSwitch({ pair, on, onChange }: { pair: ShowPair; on: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <div
      className={`flex items-start gap-3.5 rounded-[18px] border-[1.5px] p-4 transition-colors ${on ? 'border-teal bg-teal/5' : 'border-line bg-white'}`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="self-start rounded-full bg-gold px-2.5 py-0.5 text-[13px] font-extrabold text-deep">
          {pair.badge}
        </span>
        <span id={id} className="text-[16px] font-bold leading-snug">
          {pair.label}
        </span>
        <span className="text-[14px] leading-snug text-ink2">
          {pair.about.map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={id}
        onClick={() => onChange(!on)}
        className={`mt-1.5 flex h-8 w-14 shrink-0 rounded-full p-[3px] transition-colors ${on ? 'justify-end bg-teal' : 'justify-start bg-[#c4c4c4]'}`}
      >
        <span className="h-[26px] w-[26px] rounded-full bg-white shadow-[0_1px_3px_rgba(16,41,44,0.3)]" />
      </button>
    </div>
  );
}
