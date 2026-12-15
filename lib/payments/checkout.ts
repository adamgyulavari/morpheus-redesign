/**
 * The checkout: a Nyitott Műhely date (checkout) or a kezdő group (checkoutCourse). The place is
 * held (application `held` + order `pending`, one transaction, under the capacity lock), then the
 * provider's payment page — or done at once when nothing is due. An unpaid order lapses by its
 * date: nothing runs at the deadline. Paying later (the e-mailed link, the order page) takes the
 * place again if one is free (payOrder).
 */
import { randomBytes } from 'node:crypto';

import type { Payload, Where } from 'payload';

import { fits } from '@/lib/applications/capacity';
import type { Applicant } from '@/lib/applications/notify';
import { canBookShow, canSignUpWorkshop } from '@/lib/applications/rules';
import { checkSeats, seatingOf, seatsRefused } from '@/lib/applications/seats';
import {
  type ApplicantInput,
  applicantFor,
  courseInfo,
  inTransaction,
  NOBODY,
  signupKindOf,
  takenBy,
  validateInput,
  workshopFacts,
} from '@/lib/applications/server';
import { applicationSettings } from '@/lib/applications/settings';
import {
  maxPerBookingOf,
  ownHeldBookings,
  ownHeldSeats,
  seatsTaken,
  showByCode,
  showFacts,
  showInfo,
  ticketPrice,
} from '@/lib/applications/shows';
import { say } from '@/lib/messages';
import { type OrderPrice, plainPrice } from '@/lib/pricing/server';
import { errorMessage } from '@/lib/rooms/server';
import { siteUrl } from '@/payload/email';
import { relId } from '@/payload/rel';
import { uiTexts } from '@/payload/ui-texts';
import type { Application, Order, User } from '@/payload-types';

import { type Billing, clean, validateBilling } from './billing';
import { cancelOrder, latestPayment, stillPayable } from './order-page';
import {
  confirmOrder,
  lapsed,
  lockOrder,
  lockShows,
  orderApplications,
  orderByToken,
  otherShowsOf,
  queueFollowUps,
  type Result,
  resultUrl,
} from './orders';
import { queuePaymentLink } from './payment-link';
import { accountPrice, pricingOf, repriced, showPair, showsPrice, workshopPrice } from './prices';
import { paymentProvider } from './providers';
import { billingSettings } from './settings';
import { courseTarget, targetOf } from './target';

type Started =
  | Result<{ token: string; checkoutUrl: string | null }>
  /** A seated show: some of the chosen seats went meanwhile (back to the map, the details kept). */
  | { ok: false; reason: string; seatsGone: true }
  /** A seated show's order that can't be paid any more (its seats went): start again from the map. */
  | { ok: false; reason: string; restart: true }
  /** A show: the person has an order for it not yet paid — they choose (change it, or wait for it). */
  | { ok: false; reason: string; unfinished: true; also?: string };

export type CheckoutInput = ApplicantInput & { sessionId: number; billing: Billing };

/**
 * A workshop sign-up with payment. The place is held for `ordersHoldMinutes`; the answer is the
 * provider's page to go to (null: nothing to pay, it is done).
 */
export async function checkout(
  payload: Payload,
  viewer: User | null,
  input: CheckoutInput,
  now = new Date(),
): Promise<Started> {
  const begun = await begin(payload, viewer, input, 'workshop');
  if (!begun.ok) return begun;

  const ui = await uiTexts(payload);
  const settings = await applicationSettings(payload);
  const s = await payload.findByID({ collection: 'sessions', id: input.sessionId, depth: 0, disableErrors: true });
  if (s?.kind !== 'workshop') return { ok: false, reason: ui.signupErrors.noSession };
  const taken = (await takenBy(payload, 'session_id', [s.id])).get(s.id) ?? NOBODY;
  const verdict = canSignUpWorkshop(workshopFacts(s, taken), now, settings);
  if (!verdict.ok) return { ok: false, reason: say(ui.signupRules, verdict) };

  const { order: price } = await workshopPrice(payload, s, viewer, now);
  return order(payload, viewer, input, begun, now, {
    again: { session: { equals: s.id } },
    application: { kind: 'workshop', session: s.id },
    order: { kind: 'workshop', ...price },
  });
}

export type CourseCheckoutInput = ApplicantInput & {
  groupId: number;
  /** The chosen payment option (the group's "Fizetési lehetőségek"). */
  optionId: string;
  billing: Billing;
};

/** What is paid now for a payment option: all of it, or the first of its instalments. */
export function dueNow(option: { amount: number; installments?: number | null }) {
  const parts = Math.max(1, Math.round(option.installments ?? 1));
  return { parts, amount: Math.max(0, Math.round(option.amount / parts)) };
}

/**
 * A kezdő sign-up with payment: a group with "Online fizetés jelentkezéskor", one of its payment
 * options. Paid means admitted (after-paid.ts). Without a group the sign-up stays free.
 */
export async function checkoutCourse(
  payload: Payload,
  viewer: User | null,
  input: CourseCheckoutInput,
  now = new Date(),
): Promise<Started> {
  const begun = await begin(payload, viewer, input, 'beginner');
  if (!begun.ok) return begun;
  const ui = await uiTexts(payload);
  const t = ui.checkoutErrors;

  const group = await payload.findByID({
    collection: 'courseGroups',
    id: input.groupId,
    depth: 0,
    disableErrors: true,
  });
  if (!group || signupKindOf(group) !== 'beginner' || !group.signup?.payOnline)
    return { ok: false, reason: t.notThisWay };
  const option = (group.signup.options ?? []).find((o) => o.id === input.optionId);
  if (!option) return { ok: false, reason: t.chooseOption };
  const courseId = relId(group.course);
  const course = courseId
    ? await payload.findByID({ collection: 'courses', id: courseId, depth: 0, disableErrors: true })
    : null;
  if (!course) return { ok: false, reason: t.notThisWay };
  const target = await courseTarget(payload, course, group, now);
  if (!target.verdict.ok) return { ok: false, reason: say(ui.signupRules, target.verdict) };

  const { parts, amount } = dueNow(option);
  return order(payload, viewer, input, begun, now, {
    again: { courseGroup: { equals: group.id } },
    // the collection's hook sets the group's course
    application: { kind: 'beginner', courseGroup: group.id },
    order: {
      kind: 'beginner',
      ...plainPrice(
        [course.title, courseInfo(group).title, option.label]
          .join(' — ')
          .concat(parts > 1 ? ` (1. részlet a ${parts}-ből)` : ''),
        amount,
      ),
      plan: { label: option.label, total: option.amount, parts },
    },
  });
}

export type ShowCheckoutInput = ApplicantInput & {
  showId: number;
  seats: number;
  billing: Billing;
  /** A seated show: the seats chosen on the map (claimed when the order is placed). */
  seatIds?: string[];
  /** "Módosítani szeretném": their unpaid order for this show is given up for this one. */
  replace?: boolean;
  /** A guest: the bookings of the unpaid order this browser started (only that one may be changed). */
  started?: number[];
  /** "Mindkét előadásra kérek jegyet": as many tickets for this show too (its code; the one the page offered). */
  pair?: string;
};

/** Tickets for a show booked on the site (a free one is booked without the checkout). */
export async function checkoutShow(
  payload: Payload,
  viewer: User | null,
  input: ShowCheckoutInput,
  now = new Date(),
): Promise<Started> {
  const begun = await begin(payload, viewer, input, 'show');
  if (!begun.ok) return begun;
  const ui = await uiTexts(payload);
  const s = await payload.findByID({ collection: 'shows', id: input.showId, depth: 1, disableErrors: true });
  if (s?.bookingMode !== 'internal' || ticketPrice(s) === 0)
    return { ok: false, reason: ui.checkoutErrors.showNotThisWay };
  const maxPerBooking = maxPerBookingOf(s, (await billingSettings(payload)).showDefaults.maxPerBooking);
  // their own hold (another number of tickets) is replaced: its seats are theirs to take
  const own = await ownHeldSeats(payload, s.id, viewer?.email ?? input.email);
  const taken = ((await seatsTaken(payload, [s.id])).get(s.id) ?? 0) - own;
  const verdict = canBookShow(showFacts(s, taken), input.seats, maxPerBooking, now);
  if (!verdict.ok) return { ok: false, reason: say(ui.signupRules, verdict) };
  // both shows: the very one the page offered, still a pair (its own hold counts as free), its tickets free too
  const other = input.pair ? await showByCode(payload, input.pair) : null;
  const pair = other
    ? await showPair(payload, s, viewer, now, { only: other.id, email: viewer?.email ?? input.email })
    : null;
  if (input.pair && !pair) return { ok: false, reason: ui.showBooking.pairGone };
  if (pair) {
    const there = canBookShow(showFacts(pair.show, pair.taken), input.seats, pair.limit, now);
    if (!there.ok) return { ok: false, reason: `${showInfo(pair.show).title}: ${say(ui.signupRules, there)}` };
  }
  const shows = pair ? [s, pair.show] : [s];
  // a seated show: the chosen seats still free? (their own unfinished order, replaced, doesn't count);
  // the booking claims them when it is saved, under the lock
  const seated = seatingOf(s);
  const ids = [...new Set(input.seatIds ?? [])];
  // an order for this show not yet paid (perhaps paid, the answer not here yet): never given up
  // unasked — the person says whether to change it or to wait for it
  const who = viewer ? { userId: viewer.id } : { email: input.email };
  const held = (await Promise.all(shows.map((x) => ownHeldBookings(payload, x.id, who)))).flat();
  // only the ones that may still be paid ask; dead ones (hold gone, no live payment) are replaced unasked
  const mine = await stillPayable(payload, held, now);
  if (mine.length) {
    // only its owner changes it: signed in, or the browser that started it — not anyone typing the address
    const theirs = viewer !== null || mine.every((id) => input.started?.includes(id));
    if (!theirs) return { ok: false, reason: ui.showBooking.unfinishedSignIn };
    if (!input.replace) {
      // bought with another show: changing it gives that one up too (said by the checkbox)
      const apps = await payload.find({ collection: 'applications', where: { id: { in: mine } }, depth: 1 });
      const also = await otherShowsOf(
        payload,
        apps.docs.flatMap((a) => (typeof a.order === 'object' && a.order ? [a.order] : [])),
        shows.map((x) => x.id),
      );
      return { ok: false, reason: ui.showBooking.unfinishedFound, unfinished: true, also };
    }
  }
  if (seated) {
    if (ids.length !== input.seats) return { ok: false, reason: ui.seating.choose };
    const check = await checkSeats(payload, s, ids, { except: held });
    if (!check.ok)
      return 'reason' in check
        ? { ok: false, reason: ui.showBooking.closed }
        : { ok: false, reason: ui.seating.gone, seatsGone: true };
  }
  return order(payload, viewer, input, begun, now, {
    // "Módosítani szeretném": their unpaid order is cancelled for this one (its seats are free to take again)
    replaces: input.replace || held.length > mine.length ? { show: { in: shows.map((x) => x.id) } } : undefined,
    context: seated ? { seatIds: ids } : undefined,
    application: { kind: 'show', show: s.id, seats: input.seats },
    also: pair ? [{ kind: 'show', show: pair.show.id, seats: input.seats }] : undefined,
    order: {
      kind: 'show',
      ...(
        await showsPrice(
          payload,
          // seated: its seats' price categories
          shows.map((show) => ({ show, seats: input.seats, seatIds: seated && show.id === s.id ? ids : undefined })),
          viewer,
          now,
        )
      ).order,
    },
  });
}

/** Both checkouts begin alike: the person's details and billing are valid, online payment is on. */
async function begin(
  payload: Payload,
  viewer: User | null,
  input: ApplicantInput & { billing: Billing },
  kind: Application['kind'],
): Promise<Result<{ billing: Billing; holdMinutes: number }>> {
  const ui = await uiTexts(payload);
  const invalid =
    validateInput({ ...input, kind }, viewer, ui.signupErrors) ?? validateBilling(input.billing, ui.billingErrors);
  if (invalid) return { ok: false, reason: invalid };
  const rules = await billingSettings(payload);
  if (!rules.online) return { ok: false, reason: ui.checkout.paused };
  return { ok: true, billing: clean(input.billing), holdMinutes: rules.holdMinutes };
}

type NewApplication = Pick<Application, 'kind'> &
  Partial<Pick<Application, 'session' | 'courseGroup' | 'course' | 'show' | 'seats'>>;

type NewOrder = {
  /** The person's applications for the same thing (its unpaid order is paid again), if any counts. */
  again?: Where;
  /** For the application's hooks: a seated show's chosen seats (`seatIds`). */
  context?: Record<string, unknown>;
  /** Their other unpaid orders this one replaces (a show with another number of tickets). */
  replaces?: Where;
  application: NewApplication;
  /** More applications bought with it in the same order (two shows together), held alike. */
  also?: NewApplication[];
  order: OrderPrice & { kind: Order['kind']; plan?: Order['plan'] };
};

/**
 * …and end alike: the account (its billing details saved), then the unpaid order it already has
 * for the same thing (paid again), or a new one.
 */
async function order(
  payload: Payload,
  viewer: User | null,
  input: ApplicantInput,
  { billing, holdMinutes }: { billing: Billing; holdMinutes: number },
  now: Date,
  d: NewOrder,
): Promise<Started> {
  const { applicant, created } = await applicantFor(payload, viewer, input);
  // the account's billing details: saved for the logged-in, or a brand-new account
  if (viewer || created)
    await payload.update({ collection: 'users', id: applicant.userId, data: { billing } }).catch(() => {});

  // back again with an unpaid order (held or lapsed): the same order at this page's price, a new payment
  const again = d.again && (await heldOrderOf(payload, applicant.userId, d.again));
  if (again) return payOrder(payload, await repriced(payload, again, d.order), applicant.email, now);
  // all of them (two shows: perhaps an unpaid order on each)
  for (let i = 0; d.replaces && i < 5; i++) {
    const replaced = await heldOrderOf(payload, applicant.userId, d.replaces);
    if (!replaced) break;
    await cancelOrder(payload, replaced.token);
  }
  return placeOrder(payload, applicant, billing, holdMinutes, now, d);
}

/** The person's unpaid order for this target (held, or its hold ran out), if any. */
async function heldOrderOf(payload: Payload, userId: number, target: Where): Promise<Order | null> {
  const held = await payload.find({
    collection: 'applications',
    where: { and: [{ user: { equals: userId } }, target, { status: { equals: 'held' } }] },
    depth: 1,
    limit: 1,
  });
  const o = held.docs[0]?.order;
  return o && typeof o === 'object' && o.status === 'pending' ? o : null;
}

/**
 * The held application and its order in one transaction (the capacity is counted under a lock by
 * the Applications collection), then the payment-link e-mail and the provider's page.
 */
async function placeOrder(
  payload: Payload,
  applicant: Applicant & { phone?: string | null },
  billing: Billing,
  holdMinutes: number,
  now: Date,
  d: NewOrder,
): Promise<Started> {
  const holdUntil = new Date(now.getTime() + holdMinutes * 60_000);
  let order: Order;
  try {
    order = await inTransaction(payload, async (req) => {
      // two shows: both locked first, in one order (two buyers of the same pair don't wait on each other)
      await lockShows(
        req,
        [d.application, ...(d.also ?? [])].map((a) => relId(a.show)),
      );
      const application = await payload.create({
        collection: 'applications',
        data: {
          ...d.application,
          user: applicant.userId,
          name: applicant.name,
          email: applicant.email,
          phone: applicant.phone,
          status: 'held',
          holdUntil: holdUntil.toISOString(),
        },
        req,
        context: d.context,
      });
      const o = await payload.create({
        collection: 'orders',
        data: {
          user: applicant.userId,
          application: application.id,
          kind: d.order.kind,
          label: d.order.label,
          price: d.order.amount,
          amountDue: d.order.amount,
          items: d.order.items,
          discounts: d.order.discounts,
          status: 'pending',
          expiresAt: holdUntil.toISOString(),
          billing,
          plan: d.order.plan,
          token: randomBytes(24).toString('base64url'),
        },
        req,
      });
      await payload.update({ collection: 'applications', id: application.id, data: { order: o.id }, req });
      // bought with it: held alike, the same order (their places counted under the same lock)
      for (const more of d.also ?? [])
        await payload
          .create({
            collection: 'applications',
            data: {
              ...more,
              user: applicant.userId,
              name: applicant.name,
              email: applicant.email,
              phone: applicant.phone,
              status: 'held',
              holdUntil: holdUntil.toISOString(),
              order: o.id,
            },
            req,
          })
          .catch(async (err) => {
            // which show it was (the first one's refusal speaks of the page's own show)
            const show = await payload.findByID({ collection: 'shows', id: relId(more.show) ?? 0, depth: 1, req });
            throw new Error(`${showInfo(show).title}: ${errorMessage(err)}`);
          });
      return o;
    });
  } catch (err) {
    // a seated show: someone got one of the seats between the check and the save
    if (seatsRefused(err)) return { ok: false, reason: (await uiTexts(payload)).seating.gone, seatsGone: true };
    return { ok: false, reason: errorMessage(err) };
  }

  if (order.amountDue === 0) {
    await completeWithoutPayment(payload, order.id);
    return { ok: true, token: order.token, checkoutUrl: null };
  }
  // a backup a few minutes later (unless paid by then): the order page, if the payment page was closed
  await queuePaymentLink(payload, order.id, now);
  return startPayment(payload, order, applicant.email);
}

/**
 * Pay a pending order: a new payment. If its hold ran out, the place is taken again first —
 * when the date is still open and a place is free.
 */
async function payOrder(payload: Payload, order: Order, email: string, now: Date): Promise<Started> {
  if (!lapsed(order, now)) return startPayment(payload, order, email);
  const ui = await uiTexts(payload);
  const t = ui.checkoutErrors;
  // all of the order's applications (two shows bought together: both) are taken again, or none
  const all = await orderApplications(payload, order);
  if (!all.length || all.some((a) => a.status !== 'held')) return { ok: false, reason: t.holdGone };
  const rules = await billingSettings(payload);
  if (!rules.online) return { ok: false, reason: ui.checkout.paused };
  for (const a of all) {
    const { verdict } = await targetOf(payload, a, now);
    if (!verdict.ok) return { ok: false, reason: say(ui.signupRules, verdict) };
  }
  const holdUntil = new Date(now.getTime() + rules.holdMinutes * 60_000).toISOString();
  const renewed = await inTransaction(payload, async (req) => {
    const o = await lockOrder(req, order.id);
    if (o.status !== 'pending') return null;
    // pre-checked: a refusal inside the hook would roll the whole transaction back
    await lockShows(
      req,
      all.map((a) => relId(a.show)),
    );
    for (const a of all) if (!(await fits(req, a, a.id))) return null;
    for (const a of all) await payload.update({ collection: 'applications', id: a.id, data: { holdUntil }, req });
    return payload.update({ collection: 'orders', id: o.id, data: { expiresAt: holdUntil }, req });
  }).catch((err) => {
    // a seated show whose seats went meanwhile (only the seat hook's refusal: anything else as before)
    if (order.kind === 'show' && seatsRefused(err)) return 'seatsGone' as const;
    throw err;
  });
  if (renewed === 'seatsGone') return { ok: false, reason: ui.showBooking.renewSeatsGone, restart: true };
  if (!renewed)
    return {
      ok: false,
      reason: order.kind === 'show' ? t.showSoldOut : order.kind === 'workshop' ? t.sessionFull : t.groupFull,
    };
  return startPayment(payload, renewed, email);
}

/** "Fizetés" on the order page (also from the e-mailed link): a new payment for the same order. */
export async function retryPayment(payload: Payload, token: string, now = new Date()): Promise<Started> {
  const o = await orderByToken(payload, token);
  if (o?.status !== 'pending') return { ok: false, reason: (await uiTexts(payload)).checkoutErrors.orderClosed };
  const user = await payload.findByID({ collection: 'users', id: relId(o.user) ?? 0, depth: 0 });
  // a workshop: the account's price now (a student's, also when not logged in)
  const priced = await accountPrice(payload, o);
  if (priced === 'seatsGone') {
    // its seats (their prices) can't be told: dropped, the seats are chosen again — unless a payment
    // is still open or processing at the provider (its webhook decides)
    const last = await latestPayment(payload, o);
    if (last?.status !== 'open' && last?.status !== 'pending') await cancelOrder(payload, token);
    return { ok: false, reason: (await uiTexts(payload)).showBooking.renewSeatsGone, restart: true };
  }
  return payOrder(payload, priced ? await repriced(payload, o, priced) : o, user.email, now);
}

/** A new provider payment for a pending order. */
async function startPayment(payload: Payload, order: Order, email: string): Promise<Started> {
  const provider = paymentProvider();
  try {
    const p = await provider.createPayment({
      orderId: String(order.id),
      amount: order.amountDue,
      description: `${order.label} — Morpheus Színműhely`,
      customerEmail: email,
      // back from the payment page: the order page waits a little for the provider's answer
      returnUrl: `${resultUrl(order.token)}&vissza=1`,
      webhookUrl: siteUrl('/api/payments/webhook'),
    });
    await payload.create({
      collection: 'payments',
      data: {
        order: order.id,
        provider: provider.name,
        providerPaymentId: p.providerPaymentId,
        amount: order.amountDue,
        pricing: pricingOf(order),
        status: 'open',
        log: [{ at: new Date().toISOString(), source: 'create', status: 'open' }],
      },
    });
    return { ok: true, token: order.token, checkoutUrl: p.checkoutUrl };
  } catch (err) {
    payload.logger.error({ err, msg: `payment start failed for order ${order.id}` });
    return { ok: false, reason: (await uiTexts(payload)).checkoutErrors.startFailed };
  }
}

/** Nothing due (a free date): paid without a provider. */
async function completeWithoutPayment(payload: Payload, orderId: number) {
  const done = await inTransaction(payload, async (req) => {
    const o = await lockOrder(req, orderId);
    if (o.status !== 'pending' || o.amountDue !== 0) return false;
    await confirmOrder(req, o);
    return true;
  });
  if (done) await queueFollowUps(payload, orderId);
}
