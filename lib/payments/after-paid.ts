/**
 * The `orderPaid` job (payload.config.ts), after a payment: a workshop or a show gets its
 * confirmation (with .ics); a kezdő group admits the person (the welcome e-mail); without a group it waits for staff
 * to place it. Staff get a notice; then the invoice. Safe to run again (a job retry).
 */
import type { Payload } from 'payload';
import { seatsMissing } from '@/lib/applications/late-seats';
import { pricedAt, sendAccepted } from '@/lib/applications/notify';
import { seatingOf, seatLines } from '@/lib/applications/seats';
import {
  applicantOf,
  countText,
  courseInfo,
  inTransaction,
  joinGroup,
  NOBODY,
  takenBy,
  workshopInfo,
} from '@/lib/applications/server';
import { applicationSettings } from '@/lib/applications/settings';
import { seatsTaken, showIcs, showInfo } from '@/lib/applications/shows';
import { ticketImages } from '@/lib/applications/tickets';
import { formatHuf } from '@/lib/format';
import { issueInvoice } from '@/lib/invoicing/service';
import { icsFile } from '@/lib/rooms/ics';
import { emailTexts } from '@/payload/email-texts';
import { relId } from '@/payload/rel';
import { uiTexts } from '@/payload/ui-texts';
import type { Application, Order, Session } from '@/payload-types';

import { sendOrderPaid, sendStaffPaid } from './notify';
import { boughtPrices, orderApplications } from './orders';
import { targetOf } from './target';

/** A show's part of the order: its lines (by show; an older order's: the i-th line). */
function showPart(order: Order, showId: number | null, i: number): number | undefined {
  const items = order.items ?? [];
  const mine = items.filter((x) => x.show != null && x.show === showId);
  return mine.length ? mine.reduce((sum, x) => sum + (x.total ?? 0), 0) : (items[i]?.total ?? undefined);
}

export async function afterPaid(payload: Payload, orderId: number) {
  const order = await payload.findByID({ collection: 'orders', id: orderId, depth: 1, disableErrors: true });
  // gone (deleted by staff): nothing to confirm
  const application = order && typeof order.application === 'object' ? order.application : null;
  if (!order || !application) return;
  const settings = await applicationSettings(payload);
  const user = typeof order.user === 'object' ? order.user : null;
  const applicant = applicantOf(application, user?.firstName);
  const money = { price: order.price, amountDue: order.amountDue };
  if (order.kind === 'workshop') {
    const s = await payload.findByID({ collection: 'sessions', id: relId(application.session) ?? 0, depth: 0 });
    const info = pricedAt(await workshopInfo(payload, s, settings), order.price, s.workshop?.price ?? 0);
    await sendOrderPaid(payload, applicant, info, money, {
      loggedIn: false,
      ics: workshopIcs(application.id, s, info),
    });
    const taken = (await takenBy(payload, 'session_id', [s.id])).get(s.id) ?? NOBODY;
    await sendStaffPaid(payload, settings, applicant, info, money, countText(taken, s));
  } else if (order.kind === 'show') {
    // two shows bought together: each its own e-mail (its tickets, its calendar entry, its part of the price)
    const all = await orderApplications(payload, order);
    for (const [i, a] of all.entries()) {
      const part = all.length > 1 ? showPart(order, relId(a.show), i) : undefined;
      await showPaid(
        payload,
        settings,
        applicantOf(a, user?.firstName),
        a,
        {
          price: part ?? order.price,
          amountDue: part ?? order.amountDue,
        },
        order,
      );
    }
  } else if (order.kind === 'beginner') {
    const { info } = await targetOf(payload, application, new Date());
    const groupId = relId(application.courseGroup);
    const userId = relId(application.user);
    if (groupId && userId) {
      const g = await inTransaction(payload, async (req) => {
        const group = await payload.findByID({ collection: 'courseGroups', id: groupId, depth: 0, req });
        await joinGroup(req, userId, group);
        return group;
      });
      const { common } = await emailTexts(payload);
      await sendAccepted(payload, settings, applicant, courseInfo(g), [
        { label: common.labelPaid, value: paidText(order) },
      ]);
    } else {
      await sendOrderPaid(payload, applicant, info, money, { loggedIn: false, waitingForGroup: true });
    }
    await sendStaffPaid(payload, settings, applicant, info, money);
  }
  // the invoice (Számlázz.hu e-mails it); never throws — failures are stored and reported
  await issueInvoice(payload, orderId);
}

/** A show's tickets paid: their e-mail (late, some seats gone: to the map), and staff's. */
async function showPaid(
  payload: Payload,
  settings: Awaited<ReturnType<typeof applicationSettings>>,
  applicant: ReturnType<typeof applicantOf>,
  application: Application,
  money: { price: number; amountDue: number },
  order: Order,
) {
  const s = await payload.findByID({ collection: 'shows', id: relId(application.show) ?? 0, depth: 1 });
  const shown = showInfo(s, application.seats ?? 1);
  const info = {
    ...shown,
    // seats in price categories: what these cost, not the show's range
    price: boughtPrices(order, s.id) ?? shown.price,
    seatLines: await seatLines(
      payload,
      s,
      (application.tickets ?? []).map((t) => t.seat),
    ),
  };
  // paid late and some seats went meanwhile: the e-mail says so and its button leads to the map
  const late = seatingOf(s) && seatsMissing(application) > 0;
  await sendOrderPaid(payload, applicant, info, money, {
    loggedIn: false,
    tickets: await ticketImages(payload, application, s),
    ics: showIcs(application.id, s, info),
    first: late ? (await uiTexts(payload)).seating.lateEmail : undefined,
    path: late ? `/fiokom/jegyek/${application.uid}/helyek` : undefined,
  });
  const taken = (await seatsTaken(payload, [s.id])).get(s.id) ?? 0;
  await sendStaffPaid(payload, settings, applicant, info, money, `${taken} / ${s.booking?.seats ?? 0} jegy`);
}

/** "80 000 Ft — Két részletben (1/2)" */
const paidText = (order: Order) => {
  const parts = order.plan?.parts ?? 1;
  return (
    [formatHuf(order.amountDue), order.plan?.label].filter(Boolean).join(' — ') + (parts > 1 ? ` (1/${parts})` : '')
  );
};

const workshopIcs = (applicationId: number, s: Session, info: { title: string; place?: string }) =>
  icsFile({
    uid: `application-${applicationId}@morpheus-szinmuhely.hu`,
    start: new Date(s.start),
    end: new Date(s.end),
    summary: `${info.title} — Morpheus Színműhely`,
    location: info.place,
  });
