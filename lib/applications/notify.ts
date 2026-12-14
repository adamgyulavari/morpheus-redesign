/**
 * The e-mails of sign-ups and applications. Their texts are in the admin (Beállítások → E-mailek,
 * payload/email-texts.ts); this fills them in: who, what, when, the rows and the button. Every
 * applicant e-mail leads to /fiokom — with a week-long login link when it goes to someone who may
 * not be logged in. A failed e-mail never fails what caused it; it is logged.
 */
import type { Payload } from 'payload';

import { formatHuf } from '@/lib/format';
import { momentText } from '@/lib/rooms/format';
import { fromTemplate, siteUrl } from '@/payload/email';
import { type Common, type EmailTextsRead, emailTexts } from '@/payload/email-texts';
import { APPLICATION_LINK_TTL_MS, createLoginLink } from '@/payload/magic-link';

import type { ApplicationSettings } from './settings';

export type Applicant = {
  userId: number;
  name: string;
  firstName?: string | null;
  email: string;
  phone?: string | null;
};

/** What the e-mails say about the date or course. */
export type TargetInfo = {
  /** "Nyitott Műhely" / the course group's name */
  title: string;
  /** A course application without a group (staff place it later). */
  withoutGroup?: boolean;
  /** Workshop: when; course: its dates. */
  when?: string;
  place?: string;
  /** The place on lines of its own (the hall, its address), where it stands alone. */
  placeLines?: string[];
  price?: string;
  /** The full price, crossed out next to `price` (a student's Nyitott Műhely). */
  priceWas?: string;
  /** Workshop: minimum, decision time; for the sign-up e-mail. */
  minParticipants?: number;
  cutoff?: Date;
  /** A show booking: how many tickets. */
  seats?: number;
  /** A seated show: the seats in words, a line per row ("Földszint bal oldal, 3. sor, 1–2. szék"). */
  seatLines?: string[];
};

const MY_ACCOUNT = '/fiokom';

/** The site's price format ("6000 Ft", "45 000 Ft"); undefined without a price. */
export const huf = (n: number | null | undefined) => (n == null ? undefined : formatHuf(n));

/** The info with the price paid, and the full price crossed out when that was less. */
export const pricedAt = (t: TargetInfo, price: number, listPrice: number): TargetInfo =>
  price < listPrice ? { ...t, price: huf(price), priceWas: huf(listPrice) } : t;

export type Row = { label: string; value: string; was?: string };

/** The rows about the date or course (labels: E-mailek → Közös). */
export const details = (c: Common, t: TargetInfo, extra: Row[] = []): Row[] => [
  { label: c.labelWhat, value: t.title },
  ...(t.when ? [{ label: c.labelWhen, value: t.when }] : []),
  ...(t.place ? [{ label: c.labelWhere, value: t.placeLines?.join('\n') ?? t.place }] : []),
  ...(t.price ? [{ label: c.labelPrice, value: t.price, was: t.priceWas }] : []),
  ...(t.seats
    ? [{ label: c.labelSeats, value: [String(t.seats), t.seatLines?.join('; ')].filter(Boolean).join(' — ') }]
    : []),
  ...extra,
];

/** The placeholders every sign-up e-mail can use. */
export const varsOf = (a: Applicant, t: TargetInfo) => ({
  keresztnev: a.firstName?.trim(),
  nev: a.name,
  email: a.email,
  cim: t.title,
  mikor: t.when,
  hol: t.place,
  jegyek: t.seats,
});

/** A show booking (its seats are set) gets the Jegyfoglalás tab's e-mail instead of the sign-up's. */
const forTickets = <K extends string>(t: TargetInfo, signup: K, ticket: string): string => (t.seats ? ticket : signup);

/** A show's ticket image, attached inline (the e-mail shows it by its `cid`). */
export type TicketImage = { cid: string; n: number; href: string; png: Buffer; seat?: string | null };

/** Sends (never throws: a failed e-mail is logged). `ics`: a calendar file attached; `images`: inline ones. */
export async function send(
  payload: Payload,
  to: string | string[],
  e: { subject: string; html: string },
  ics?: string,
  images: TicketImage[] = [],
) {
  const list = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!list.length) return;
  try {
    await payload.sendEmail({
      to: list,
      subject: e.subject,
      html: e.html,
      attachments: [
        ...(ics
          ? [{ filename: 'alkalom.ics', content: ics, contentType: 'text/calendar; charset=utf-8; method=PUBLISH' }]
          : []),
        ...images.map((i) => ({ filename: `jegy-${i.n}.png`, content: i.png, contentType: 'image/png', cid: i.cid })),
      ],
    });
  } catch (err) {
    payload.logger.error({ err, msg: `application e-mail failed: ${e.subject}` });
  }
}

/** The account's address for the button: a login link for those who may not be logged in. */
export async function myAccountLink(payload: Payload, userId: number, login: boolean, path = MY_ACCOUNT) {
  if (!login) return siteUrl(path);
  try {
    const { url } = await createLoginLink(payload, userId, { ttlMs: APPLICATION_LINK_TTL_MS });
    return `${url}&next=${encodeURIComponent(path)}`;
  } catch (err) {
    payload.logger.error({ err, msg: 'application e-mail: login link failed' });
    return siteUrl(path);
  }
}

/** One applicant e-mail: its template, the person, the rows, the account button. */
async function toApplicant(
  payload: Payload,
  texts: EmailTextsRead,
  key: string,
  a: Applicant,
  t: TargetInfo,
  o: {
    vars?: Record<string, string | number | undefined>;
    after?: string[];
    rows?: Row[];
    login?: boolean;
    href?: string;
    tickets?: TicketImage[];
  } = {},
  ics?: string,
) {
  const login = o.login ?? false;
  await send(
    payload,
    a.email,
    fromTemplate(
      texts,
      key,
      { ...varsOf(a, t), ...o.vars },
      {
        greet: { firstName: a.firstName },
        after: o.after,
        details: o.rows ?? details(texts.common, t),
        href: o.href ?? (await myAccountLink(payload, a.userId, login)),
        footnote: login ? texts.common.loginLinkNote : undefined,
        tickets: o.tickets,
      },
    ),
    ics,
    o.tickets,
  );
}

// ── to the applicant ────────────────────────────────────────────────────────

/** Workshop or beginner sign-up received (without online payment); professional application received. */
export async function sendReceived(
  payload: Payload,
  s: ApplicationSettings,
  a: Applicant,
  kind: 'workshop' | 'beginner' | 'professional',
  t: TargetInfo,
  account: { created: boolean; loggedIn: boolean },
) {
  const texts = await emailTexts(payload);
  const key =
    kind === 'professional'
      ? 'applicationReceived'
      : kind === 'workshop'
        ? 'signupWorkshop'
        : t.withoutGroup
          ? 'signupBeginnerNoGroup'
          : 'signupBeginner';
  await toApplicant(payload, texts, key, a, t, {
    vars: {
      minimum: t.minParticipants,
      dontes: t.cutoff ? momentText(t.cutoff) : undefined,
      lemondas: s.userCancelHours,
    },
    after: [account.created ? texts.common.accountCreated : texts.common.accountExisting],
    login: !account.loggedIn,
  });
}

/** Moved to another date (by the participant). */
export async function sendMoved(payload: Payload, a: Applicant, from: TargetInfo, to: TargetInfo) {
  const texts = await emailTexts(payload);
  const c = texts.common;
  await toApplicant(payload, texts, 'moved', a, to, {
    vars: { regi: from.when },
    rows: [
      { label: c.labelWhen, value: to.when ?? '', was: from.when },
      ...(to.place ? [{ label: c.labelWhere, value: to.placeLines?.join('\n') ?? to.place }] : []),
    ],
  });
}

/** Cancelled by the participant, or by staff. */
export async function sendCancellation(
  payload: Payload,
  _s: ApplicationSettings,
  a: Applicant,
  t: TargetInfo,
  by: 'self' | 'staff',
) {
  await toApplicant(
    payload,
    await emailTexts(payload),
    by === 'self'
      ? forTickets(t, 'cancelledBySelf', 'ticketCancelledBySelf')
      : forTickets(t, 'cancelledByStaff', 'ticketCancelledByStaff'),
    a,
    t,
  );
}

/** The workshop runs (at the cutoff). */
export async function sendWorkshopConfirmed(payload: Payload, _s: ApplicationSettings, a: Applicant, t: TargetInfo) {
  await toApplicant(payload, await emailTexts(payload), 'workshopConfirmed', a, t, { login: true });
}

/** The workshop doesn't run (minimum not met), with the next open dates. */
export async function sendWorkshopCancelled(
  payload: Payload,
  _s: ApplicationSettings,
  a: Applicant,
  t: TargetInfo,
  next: { when: string; left: string }[],
) {
  const texts = await emailTexts(payload);
  const tpl = texts.template('workshopCancelled');
  await toApplicant(payload, texts, 'workshopCancelled', a, t, {
    after: [(next.length ? tpl.nextDates : tpl.noNextDates) ?? ''].filter(Boolean),
    rows: [
      { label: tpl.cancelledLabel ?? '', value: t.when ?? t.title },
      ...next.map((n) => ({ label: tpl.nextLabel ?? '', value: `${n.when} (${n.left})` })),
    ],
    login: true,
  });
}

/** Admitted into the course ("Felvétel a kurzusba"), with a login link. */
export async function sendAccepted(
  payload: Payload,
  _s: ApplicationSettings,
  a: Applicant,
  t: TargetInfo,
  /** More rows, e.g. what was paid at the checkout. */
  extra: Row[] = [],
) {
  const texts = await emailTexts(payload);
  await toApplicant(payload, texts, 'accepted', a, t, { rows: details(texts.common, t, extra), login: true });
}

/** A message from staff to everyone registered for a date (their own words; the layout's button). */
export async function sendMessage(payload: Payload, a: Applicant, t: TargetInfo, subject: string, message: string) {
  const texts = await emailTexts(payload);
  const c = texts.common;
  const e = fromTemplate(
    // the staff's own message: the shared parts only (greeting, rows, the account button)
    { common: c, template: () => ({ subject, heading: subject, text: message, button: c.myAccountButton }) },
    'message',
    {},
    { greet: { firstName: a.firstName }, details: details(c, t), href: siteUrl(MY_ACCOUNT) },
  );
  await send(payload, a.email, e);
}

// ── to staff (notifyEmails) ─────────────────────────────────────────────────

export async function sendStaffNew(
  payload: Payload,
  s: ApplicationSettings,
  applicationId: number,
  kind: string,
  a: Applicant,
  t: TargetInfo,
  message?: string | null,
) {
  const texts = await emailTexts(payload);
  const c = texts.common;
  await send(
    payload,
    s.notifyEmails,
    fromTemplate(
      texts,
      forTickets(t, 'staffNew', 'staffTicketBooked'),
      { ...varsOf(a, t), fajta: kind },
      {
        greet: false,
        details: [
          { label: c.labelName, value: a.name },
          { label: c.labelEmail, value: a.email },
          ...(a.phone ? [{ label: c.labelPhone, value: a.phone }] : []),
          ...details(c, t),
          ...(message ? [{ label: c.labelMessage, value: message }] : []),
        ],
        href: siteUrl(`/admin/collections/applications/${applicationId}`),
      },
    ),
  );
}

export async function sendStaffCancellation(
  payload: Payload,
  s: ApplicationSettings,
  a: Applicant,
  t: TargetInfo,
  count: string,
  movedTo?: string,
) {
  const texts = await emailTexts(payload);
  const c = texts.common;
  await send(
    payload,
    s.notifyEmails,
    fromTemplate(
      texts,
      movedTo ? 'staffMoved' : forTickets(t, 'staffCancelled', 'staffTicketCancelled'),
      { ...varsOf(a, t), regi: t.when, ...(movedTo ? { mikor: movedTo } : {}) },
      {
        greet: false,
        details: [
          { label: c.labelName, value: a.name },
          { label: c.labelEmail, value: a.email },
          ...details(c, t),
          { label: c.labelCount, value: count },
        ],
      },
    ),
  );
}

/**
 * A free show booking, with its tickets: booked on the site, or a tiszteletjegy given by staff
 * (paid tickets get "Jegyvásárlás: sikeres fizetés").
 */
export async function sendShowRegistered(
  payload: Payload,
  a: Applicant,
  t: TargetInfo,
  account: { created: boolean; loggedIn: boolean },
  tickets: TicketImage[],
  ics: string,
  template: 'ticketBooked' | 'ticketComplimentary' = 'ticketBooked',
) {
  const texts = await emailTexts(payload);
  const tpl = texts.template(template);
  await toApplicant(
    payload,
    texts,
    template,
    a,
    t,
    {
      after: [(account.created ? tpl.accountCreated : tpl.accountExisting) ?? ''].filter(Boolean),
      login: !account.loggedIn,
      tickets,
    },
    ics,
  );
}
