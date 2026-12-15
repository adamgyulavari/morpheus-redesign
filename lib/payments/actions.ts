'use server';

/**
 * The checkout page (/fizetes) and the result page (/fizetes/eredmeny). Prices and credit come
 * only from the server; bots get a honeypot and rate limits (per IP and per address).
 */
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { showByCode } from '@/lib/applications/shows';
import { getCurrentUser, payloadClient } from '@/lib/auth';
import { allow, clientIp } from '@/payload/magic-link';
import { uiTexts } from '@/payload/ui-texts';
import { checkout, checkoutCourse, checkoutShow, retryPayment } from './checkout';
import { cancelOrder, orderStatus } from './order-page';
import { resultUrl } from './orders';
import { groupByCode, sessionByCode } from './target';
import { rememberedApplications, rememberOrder } from './unfinished';

export type CheckoutState = {
  error?: string;
  values?: Record<string, string>;
  /** A seated show: some chosen seats went meanwhile — back to the map (the details stay). */
  seatsGone?: boolean;
  /** A show: an order of theirs not yet paid — the form asks whether to change it (`csere`). */
  unfinished?: boolean;
  /** The unfinished order's other show (bought together): changing it gives that up too. */
  unfinishedAlso?: string;
};

const MAX_PER_IP = 10;
const MAX_PER_EMAIL = 5;

const str = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const FIELDS = [
  'lastName',
  'firstName',
  'email',
  'phone',
  'billingName',
  'zip',
  'city',
  'address',
  'country',
  'taxNumber',
] as const;

/** What the checkouts share: the fields, the honeypot, the terms (a show's own words), the rate limits. */
async function readCheckout(form: FormData, show = false) {
  const values = Object.fromEntries(FIELDS.map((f) => [f, str(form, f)])) as Record<(typeof FIELDS)[number], string>;
  values.email = values.email.toLowerCase();
  const payload = await payloadClient();
  const ui = await uiTexts(payload);
  const t = ui.checkoutErrors;
  // honeypot: people don't see it; bots fill it in and get nowhere
  if (str(form, 'website')) return { values, error: t.invalid };
  if (form.get('terms') !== 'on') return { values, error: show ? ui.showBooking.terms : t.terms };
  const viewer = await getCurrentUser();
  const ip = clientIp(await headers());
  const email = viewer?.email ?? values.email;
  if (!allow(`checkout-ip:${ip}`, MAX_PER_IP) || (email && !allow(`checkout-email:${email}`, MAX_PER_EMAIL)))
    return { values, error: t.tooMany };
  const input = {
    lastName: values.lastName,
    firstName: values.firstName,
    email: values.email,
    phone: values.phone,
    billing: {
      name: values.billingName,
      zip: values.zip,
      city: values.city,
      address: values.address,
      country: values.country,
      taxNumber: values.taxNumber,
    },
  };
  return { values, viewer, input, payload, ui };
}

/** A Nyitott Műhely date (`alkalom`: its public code). */
export async function checkoutAction(_: CheckoutState, form: FormData): Promise<CheckoutState> {
  const c = await readCheckout(form);
  if (!c.input) return { error: c.error, values: c.values };
  const session = await sessionByCode(c.payload, str(form, 'alkalom'));
  if (!session) return { error: c.ui.signupErrors.noSession, values: c.values };
  const r = await checkout(c.payload, c.viewer, { ...c.input, sessionId: session.id });
  if (!r.ok) return { error: r.reason, values: c.values };
  redirect(r.checkoutUrl ?? resultUrl(r.token));
}

/** A kezdő group (`csoport`: its public code; `opcio`: its payment option). */
export async function courseCheckoutAction(_: CheckoutState, form: FormData): Promise<CheckoutState> {
  const c = await readCheckout(form);
  const values = { ...c.values, opcio: str(form, 'opcio') };
  if (!c.input) return { error: c.error, values };
  const group = await groupByCode(c.payload, str(form, 'csoport'));
  if (!group) return { error: c.ui.signupErrors.noGroup, values };
  const r = await checkoutCourse(c.payload, c.viewer, { ...c.input, groupId: group.id, optionId: str(form, 'opcio') });
  if (!r.ok) return { error: r.reason, values };
  redirect(r.checkoutUrl ?? resultUrl(r.token));
}

/** Tickets for a show (`eloadas`: its public code; `jegyek`: how many). */
export async function showCheckoutAction(_: CheckoutState, form: FormData): Promise<CheckoutState> {
  const c = await readCheckout(form, true);
  const values = { ...c.values, jegyek: str(form, 'jegyek'), mindketto: str(form, 'mindketto') };
  if (!c.input) return { error: c.error, values };
  const show = await showByCode(c.payload, str(form, 'eloadas'));
  if (!show) return { error: c.ui.signupErrors.noShow, values };
  const seatIds = str(form, 'helyek').split(',').filter(Boolean);
  const r = await checkoutShow(c.payload, c.viewer, {
    ...c.input,
    showId: show.id,
    seats: Number(values.jegyek) || 0,
    seatIds,
    replace: form.get('csere') === 'on',
    pair: str(form, 'mindketto') || undefined,
    started: c.viewer ? [] : await rememberedApplications(c.payload),
  });
  if (!r.ok)
    return {
      error: r.reason,
      values,
      seatsGone: 'seatsGone' in r,
      unfinished: 'unfinished' in r,
      unfinishedAlso: 'unfinished' in r ? r.also : undefined,
    };
  // back on the show's page later, it offers this order (pay, or wait for it, or change it)
  await rememberOrder(r.token);
  redirect(r.checkoutUrl ?? resultUrl(r.token));
}

/** The result page's poll: the order's state (refreshed from the provider while pending). */
export async function orderStatusAction(token: string) {
  return orderStatus(await payloadClient(), token);
}

/** "Újrapróbálom": a new payment for the same order. */
export async function retryPaymentAction(token: string): Promise<{ error?: string; restart?: boolean }> {
  const r = await retryPayment(await payloadClient(), token);
  // its seats went: no paying it — the page offers to choose seats again
  if (!r.ok) return { error: r.reason, ...('restart' in r ? { restart: true } : {}) };
  redirect(r.checkoutUrl ?? resultUrl(r.token));
}

/** "Mégse": the place is let go. */
export async function cancelOrderAction(token: string): Promise<{ error?: string; done?: boolean }> {
  const r = await cancelOrder(await payloadClient(), token);
  return r.ok ? { done: true } : { error: r.reason };
}
