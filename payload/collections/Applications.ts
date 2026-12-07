import { randomBytes } from 'node:crypto';

import type { CollectionConfig, PayloadRequest, Where } from 'payload';
import { fits } from '@/lib/applications/capacity';
import {
  APPLICATION_KINDS,
  type ApplicationKind,
  type ApplicationStatus,
  REVIEW_STATUSES,
  SIGNUP_STATUSES,
} from '@/lib/applications/labels';
import { ACTIVE_STATUSES, isActive, PLACE_STATUSES, takesPlace } from '@/lib/applications/rules';
import { claimableSeats, forgetApplicationSeats, readingOrder, seatingOf, syncSeats } from '@/lib/applications/seats';
import { whenText } from '@/lib/rooms/format';
import { options } from '@/lib/rooms/labels';

import { isStaffOrAdmin, userIsStaffOrAdmin } from '../access';
import { publicId, relationship, text, textarea } from '../fields';
import { type Rel, relId } from '../rel';
import { collectionRevalidation } from '../revalidate';
import { failer } from './placement';

type ApplicationDoc = {
  id?: number;
  kind?: ApplicationKind;
  status?: ApplicationStatus;
  user?: Rel;
  session?: Rel;
  courseGroup?: Rel;
  course?: Rel;
  show?: Rel;
  seats?: number | null;
  tickets?: { id?: string | null; code: string; seat?: string | null; usedAt?: string | null; usedBy?: Rel }[] | null;
  holdUntil?: string | null;
  name?: string;
};

const fail = failer('applications');

/** The seats a show booking keeps, worked out before the save and written after it (lib/applications/seats.ts). */
const SEAT_PLAN = 'seatPlans';

/**
 * The seat plans from beforeChange to afterChange, one per booking (its id; 'new' while created):
 * a bulk edit in the admin saves several bookings at once on one request.
 */
const seatPlans = (req: PayloadRequest): Record<string, SeatPlan> => {
  req.context[SEAT_PLAN] ??= {};
  return req.context[SEAT_PLAN] as Record<string, SeatPlan>;
};
const planKey = (id: number | undefined) => (id ? String(id) : 'new');
type SeatPlan = { showId: number; seats: string[]; until: Date | null };
const isPlace = (s?: ApplicationStatus | null) => (PLACE_STATUSES as readonly string[]).includes(s ?? '');

/**
 * A seated show's booking: the seats it keeps. A new one takes the seats chosen on the map
 * (`context.seatIds`), all of them or none ('taken'); so does a hold renewed. Paid (registered)
 * it keeps what is still free of its own — after a late payment, perhaps fewer, and the person
 * chooses the rest (`context.seatIds` again). Closed: none. Null: not seated, or nothing about
 * the seats changed.
 */
async function planSeats(
  req: PayloadRequest,
  a: ApplicationDoc,
  before: ApplicationDoc,
  { operation, status }: { operation: string; status: ApplicationStatus },
): Promise<SeatPlan | 'taken' | null> {
  // req.context, not the hook's `context`: a nested Local API call replaces req.context with a copy
  const context = req.context;
  delete seatPlans(req)[planKey(before.id)];
  const showId = relId(a.show);
  if (!showId) return null;
  const chosen = Array.isArray(context.seatIds)
    ? context.seatIds.filter((id): id is string => typeof id === 'string')
    : [];
  const takes = isPlace(status);
  if (!takes && !isPlace(before.status)) return null;
  const unchanged =
    operation === 'update' &&
    !chosen.length &&
    before.status === status &&
    sameTargetOf(before, a) &&
    (before.holdUntil ?? null) === (a.holdUntil ?? null);
  if (unchanged) return null;
  const show = await req.payload.findByID({ collection: 'shows', id: showId, depth: 0, req, disableErrors: true });
  if (!seatingOf(show)) return null;
  let plan: SeatPlan = { showId, seats: [], until: null };
  if (takes && show) {
    const free = await claimableSeats(req, show, { applicationId: before.id, chosen, reseat: context.reseat === true });
    const n = Math.max(1, a.seats ?? 1);
    if ((operation === 'create' || status === 'held') && free.length < n) return 'taken';
    plan = {
      showId,
      seats: readingOrder(show, free.slice(0, n)),
      until: status === 'held' && a.holdUntil ? new Date(a.holdUntil) : null,
    };
  }
  seatPlans(req)[planKey(before.id)] = plan;
  return plan;
}

const sameTargetOf = (a: ApplicationDoc, b: ApplicationDoc) =>
  relId(a.show) === relId(b.show) &&
  (a.seats ?? 1) === (b.seats ?? 1) &&
  relId(a.session) === relId(b.session) &&
  relId(a.courseGroup) === relId(b.courseGroup) &&
  relId(a.course) === relId(b.course);

const SIGNUP = Object.keys(SIGNUP_STATUSES) as ApplicationStatus[];
/** Statuses that end an application (`cancelledAt` is set). */
const CLOSED: ApplicationStatus[] = ['cancelled', 'withdrawn', 'moved'];
const REVIEW = Object.keys(REVIEW_STATUSES) as ApplicationStatus[];
export const statusesOf = (kind: ApplicationKind) => (kind === 'professional' ? REVIEW : SIGNUP);
export const initialStatus = (kind: ApplicationKind): ApplicationStatus =>
  kind === 'professional' ? 'new' : 'registered';

/** "Nyitott Műhely, okt. 18., szo 10:00–13:00" or the group's name. */
async function targetOf(req: PayloadRequest, a: ApplicationDoc): Promise<string> {
  const showId = relId(a.show);
  if (a.kind === 'show' && showId) {
    const s = await req.payload.findByID({ collection: 'shows', id: showId, depth: 0, req, disableErrors: true });
    return s ? `${s.title} (${a.seats ?? 1} jegy)` : '';
  }
  const sessionId = relId(a.session);
  if (a.kind === 'workshop' && sessionId) {
    const s = await req.payload.findByID({ collection: 'sessions', id: sessionId, depth: 0, req, disableErrors: true });
    return s ? `${s.displayTitle}, ${whenText(s.start, s.end)}` : '';
  }
  const groupId = relId(a.courseGroup);
  if (!groupId) {
    const courseId = relId(a.course);
    const c = courseId
      ? await req.payload.findByID({ collection: 'courses', id: courseId, depth: 0, req, disableErrors: true })
      : null;
    return `${c?.title ?? APPLICATION_KINDS[a.kind ?? 'professional']} (csoport nélkül)`;
  }
  const g = await req.payload.findByID({ collection: 'courseGroups', id: groupId, depth: 0, req, disableErrors: true });
  return g?.title ?? '';
}

/**
 * Every sign-up: a Nyitott Műhely date, a beginner course, or a professional application. Created
 * by the site's forms (lib/applications) or by staff; the person's account is always set.
 * At most one active application per person and date / course (database guard, see the migration);
 * places are counted under a row lock.
 */
export const Applications: CollectionConfig = {
  slug: 'applications',
  labels: { singular: 'Jelentkezés', plural: 'Összes jelentkezés' },
  access: {
    // their own for the student area; everything else goes through the server code
    read: ({ req: { user } }) =>
      userIsStaffOrAdmin(user) ? true : user ? ({ user: { equals: user.id } } satisfies Where) : false,
    create: isStaffOrAdmin,
    update: isStaffOrAdmin,
    delete: isStaffOrAdmin,
  },
  admin: {
    useAsTitle: 'displayTitle',
    defaultColumns: ['name', 'kind', 'target', 'status', 'createdAt', 'paidOffline'],
    listSearchableFields: ['name', 'email', 'target'],
    description:
      'Minden jelentkezés: Nyitott Műhely alkalmak, kezdő kurzusok, szakmai pályázatok. A résztvevők a fiókjuk áttekintőjén (/fiokom) követik.',
  },
  defaultSort: '-createdAt',
  hooks: {
    // the places left on the public pages
    ...collectionRevalidation('applications'),
    beforeChange: [
      async ({ data, originalDoc, operation, req }) => {
        const before = (originalDoc ?? {}) as ApplicationDoc;
        const a = { ...before, ...(data as ApplicationDoc) };
        const kind = a.kind;
        if (!kind) return fail('kind', 'Válaszd ki a jelentkezés fajtáját.', req);
        if (operation === 'create' && !data.status) data.status = initialStatus(kind);
        const status = (data.status ?? a.status) as ApplicationStatus;
        if (!statusesOf(kind).includes(status))
          fail('status', 'Ez az állapot ennél a jelentkezésnél nem választható.', req);
        if (!relId(a.user)) fail('user', 'Add meg, ki jelentkezik.', req);
        if (kind === 'show') {
          if (!relId(a.show)) fail('show', 'Válaszd ki az előadás-időpontot.', req);
          if (!((a.seats ?? 0) >= 1)) fail('seats', 'Legalább egy jegy kell.', req);
          data.session = null;
          data.courseGroup = null;
          data.course = null;
        } else if (kind === 'workshop') {
          if (!relId(a.session)) fail('session', 'Válaszd ki az alkalmat.', req);
          data.show = null;
          data.courseGroup = null;
        } else {
          data.show = null;
          if (kind === 'beginner' && !relId(a.courseGroup) && !relId(a.course))
            fail('courseGroup', 'Válaszd ki a csoportot vagy a kurzust.', req);
          data.session = null;
          // the group's course, so a group-less application and a placed one point to the same course
          const groupId = relId(a.courseGroup);
          if (groupId && relId(data.courseGroup) !== relId(before.courseGroup)) {
            const g = await req.payload.findByID({
              collection: 'courseGroups',
              id: groupId,
              depth: 0,
              req,
              disableErrors: true,
            });
            if (relId(g?.course)) data.course = relId(g?.course);
          }
          a.course = data.course ?? a.course;
        }
        // one active application per person and date / course (the unique indexes are the guarantee);
        // a show: tickets may be bought again and again, only one unpaid order at a time
        const once = a.kind === 'show' ? status === 'held' : isActive(status);
        const wasOnce = a.kind === 'show' ? before.status === 'held' : isActive(before.status as ApplicationStatus);
        if (once && (!wasOnce || !sameTargetOf(before, a))) {
          const target: Where =
            a.kind === 'show'
              ? { show: { equals: relId(a.show) } }
              : a.kind === 'workshop'
                ? { session: { equals: relId(a.session) } }
                : relId(a.courseGroup)
                  ? { courseGroup: { equals: relId(a.courseGroup) } }
                  : {
                      and: [
                        { courseGroup: { exists: false } },
                        { kind: { equals: a.kind } },
                        { course: relId(a.course) ? { equals: relId(a.course) } : { exists: false } },
                      ],
                    };
          const { totalDocs } = await req.payload.count({
            collection: 'applications',
            where: {
              and: [
                { user: { equals: relId(a.user) } },
                target,
                { status: a.kind === 'show' ? { equals: 'held' } : { in: [...ACTIVE_STATUSES] } },
                ...(before.id ? [{ id: { not_equals: before.id } }] : []),
              ],
            },
            req,
          });
          if (totalDocs)
            fail(
              a.kind === 'show' ? 'show' : a.kind === 'workshop' ? 'session' : 'courseGroup',
              a.kind === 'show'
                ? 'Erre az előadásra már van egy befejezetlen jegyvásárlásod: fejezd be, vagy szakítsd meg.'
                : a.kind === 'workshop'
                  ? 'Erre az alkalomra már jelentkeztél.'
                  : 'Erre a kurzusra már jelentkeztél.',
              req,
            );
        }
        // a place is taken (again — also a hold that ran out, then paid): count under a lock
        const takes = (PLACE_STATUSES as readonly string[]).includes(status);
        const took =
          operation === 'update' &&
          takesPlace(
            before.status as ApplicationStatus,
            before.holdUntil ? new Date(before.holdUntil) : null,
            new Date(),
          );
        if (takes && (!took || !sameTargetOf(before, a)) && !(await fits(req, a, before.id)))
          fail(
            a.kind === 'show' ? 'seats' : a.kind === 'workshop' ? 'session' : 'courseGroup',
            a.kind === 'show'
              ? 'Erre az előadásra nincs ennyi szabad jegy.'
              : a.kind === 'workshop'
                ? 'Ez az alkalom megtelt.'
                : 'Ez a kurzus megtelt.',
            req,
          );

        if (CLOSED.includes(status) && before.status !== status) data.cancelledAt ??= new Date().toISOString();
        // a seated show: the seats it has (claimed under the show's lock), written after the save
        const plan = kind === 'show' ? await planSeats(req, a, before, { operation, status }) : null;
        if (plan === 'taken')
          fail(
            'tickets',
            operation === 'create' && !Array.isArray(req.context.seatIds)
              ? 'Számozott helyes előadásra az előadás Jegyek oldalán, a térképen adhatsz jegyet.'
              : 'Közben elkelt a kiválasztott székek egy része. Válassz újakat.',
            req,
          );
        // a show booking that holds: a ticket (its code) per seat — the ones it has are kept
        if (kind === 'show' && status === 'registered') {
          const have = a.tickets ?? [];
          const seats = Math.max(1, a.seats ?? 1);
          if (have.length !== seats)
            data.tickets = [
              ...have.slice(0, seats),
              ...Array.from({ length: Math.max(0, seats - have.length) }, () => ({
                code: randomBytes(12).toString('base64url'),
              })),
            ];
          // each ticket its seat (none: a late payment whose seats went, waiting for new ones)
          // (a ticket keeps its seat while the booking has it; new seats go to the tickets without one)
          if (plan && typeof plan === 'object') {
            const tickets = (data.tickets ?? have) as NonNullable<ApplicationDoc['tickets']>;
            const kept = tickets.map((t) => (t.seat && plan.seats.includes(t.seat) ? t.seat : null));
            const rest = plan.seats.filter((id) => !kept.includes(id));
            data.tickets = tickets.map((t, i) => ({ ...t, seat: kept[i] ?? rest.shift() ?? null }));
          }
        }
        const target = await targetOf(req, a);
        data.target = target;
        data.displayTitle = `${a.name ?? ''} — ${target}`;
        return data;
      },
    ],
    beforeDelete: [async ({ id, req }) => forgetApplicationSeats(req, Number(id))],
    afterChange: [
      async ({ doc, req, operation }) => {
        const plans = seatPlans(req);
        const key = operation === 'create' ? 'new' : String(doc.id);
        const plan = plans[key];
        if (!plan) return doc;
        delete plans[key];
        await syncSeats(req, plan.showId, doc.id, plan);
        return doc;
      },
      ...(collectionRevalidation('applications').afterChange ?? []),
    ],
  },
  fields: [
    { name: 'displayTitle', label: 'Megnevezés', type: 'text', admin: { readOnly: true, hidden: true } },
    publicId(),
    {
      type: 'row',
      fields: [
        {
          name: 'kind',
          label: 'Fajta',
          type: 'select',
          required: true,
          index: true,
          options: options(APPLICATION_KINDS),
        },
        {
          name: 'status',
          label: 'Állapot',
          type: 'select',
          index: true,
          options: options({ ...SIGNUP_STATUSES, ...REVIEW_STATUSES }),
          admin: {
            description:
              'Nyitott Műhely és kezdő: Fizetésre vár / Jelentkezett (fizetett) / Lemondva / Áthelyezve. Szakmai: Új / Interjú / Felvéve / Elutasítva / Visszavonta.',
          },
        },
      ],
    },
    { ...relationship('user', 'Fiók', 'users', { required: true }), index: true },
    {
      ...relationship('session', 'Alkalom', 'sessions'),
      index: true,
      filterOptions: { kind: { equals: 'workshop' } },
      admin: { condition: (_, s) => s?.kind === 'workshop' },
    },
    {
      ...relationship('courseGroup', 'Kurzus (csoport)', 'courseGroups', {
        description: 'Üresen: csoport nélküli jelentkezés — felvételkor kell kiválasztani.',
      }),
      index: true,
      admin: { condition: (_, s) => s?.kind === 'beginner' || s?.kind === 'professional' },
    },
    {
      ...relationship('show', 'Előadás-időpont', 'shows'),
      index: true,
      admin: { condition: (_, s) => s?.kind === 'show' },
    },
    {
      name: 'seats',
      label: 'Jegyek',
      type: 'number',
      min: 1,
      defaultValue: 1,
      admin: { condition: (_, s) => s?.kind === 'show' },
    },
    {
      // one per seat, once the booking holds (free: at once; paid: when paid) — each a QR code
      name: 'tickets',
      label: 'Jegyek (QR-kódok)',
      labels: { singular: 'Jegy', plural: 'Jegyek' },
      type: 'array',
      admin: {
        condition: (_, s) => s?.kind === 'show',
        readOnly: true,
        description: 'Automatikus. A bejáratnál a QR-kód a /jegy/… oldalra visz; ott a munkatárs felhasználja.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'code', label: 'Kód', type: 'text', required: true, unique: true, index: true },
            // a seated show's seat (its id in the show's seat map)
            // (set by the booking's save from the seats it claims — not edited by hand)
            { name: 'seat', label: 'Szék', type: 'text', admin: { readOnly: true } },
            {
              name: 'usedAt',
              label: 'Felhasználva',
              type: 'date',
              admin: { date: { pickerAppearance: 'dayAndTime' } },
            },
            relationship('usedBy', 'Beengedte', 'users'),
          ],
        },
      ],
    },
    {
      ...relationship('course', 'Kurzus', 'courses', {
        description: 'Automatikus a csoportból; csoport nélküli jelentkezésnél ez mondja meg, melyik kurzusra.',
      }),
      index: true,
      admin: { condition: (_, s) => s?.kind === 'beginner' || s?.kind === 'professional' },
    },
    { name: 'target', label: 'Mire', type: 'text', admin: { readOnly: true } },
    {
      type: 'row',
      fields: [
        text('name', 'Név', { required: true }),
        { name: 'email', label: 'E-mail', type: 'email', required: true },
        text('phone', 'Telefon'),
      ],
    },
    textarea('message', 'Üzenet', { description: 'Szakmainál: motiváció és tapasztalat.' }),
    {
      type: 'row',
      fields: [
        {
          ...relationship('movedTo', 'Áthelyezve ide', 'applications'),
          admin: { readOnly: true, condition: (_, s) => s?.status === 'moved' },
        },
        { ...text('cancelReason', 'Lemondás oka'), admin: { condition: (_, s) => s?.status === 'cancelled' } },
        {
          name: 'cancelledAt',
          label: 'Lemondva / lezárva',
          type: 'date',
          admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime', displayFormat: 'yyyy. MM. dd. HH:mm' } },
        },
      ],
    },
    {
      ...relationship('order', 'Rendelés', 'orders'),
      admin: { readOnly: true, position: 'sidebar', condition: (_, s) => Boolean(s?.order) },
    },
    {
      name: 'holdUntil',
      label: 'Fizetésre vár eddig',
      type: 'date',
      index: true,
      admin: {
        readOnly: true,
        position: 'sidebar',
        condition: (_, s) => s?.status === 'held',
        date: { pickerAppearance: 'dayAndTime', displayFormat: 'yyyy. MM. dd. HH:mm' },
        description: 'Addig tartjuk a helyet, amíg a fizetés lezajlik.',
      },
    },
    {
      // set by Előadások → Jegyek → Tiszteletjegy (lib/applications/show-bookings.ts)
      name: 'complimentary',
      label: 'Tiszteletjegy',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => data?.kind === 'show',
        description: 'Munkatárs adta, ingyen. Az Előadások listában a Jegyek oszlopra kattintva adható.',
      },
    },
    {
      name: 'paidOffline',
      label: 'Fizetve',
      type: 'checkbox',
      defaultValue: false,
      // a show's tickets are paid online (their order) or free: not ticked by hand
      admin: {
        position: 'sidebar',
        condition: (data) => data?.kind !== 'show',
        description: 'Átutalás / készpénz — ha nem online fizetett.',
      },
    },
    {
      ...text('paymentNote', 'Fizetés megjegyzés', { description: 'Pl. „átutalta 10.12.”' }),
      admin: { position: 'sidebar', condition: (data) => data?.kind !== 'show' },
    },
    textarea('staffNotes', 'Belső megjegyzés', { description: 'Csak a munkatársak látják.' }),
  ],
};
