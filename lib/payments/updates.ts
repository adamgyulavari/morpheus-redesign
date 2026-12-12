/**
 * The provider's answer about a payment (webhook, order page, mock): the provider is asked, the
 * change is applied once (statuses only forward, under the order's row lock), and what follows
 * runs after the transaction (provider calls and e-mails never run inside it).
 */
import type { Payload, PayloadRequest } from 'payload';

import { fits } from '@/lib/applications/capacity';
import { inTransaction } from '@/lib/applications/server';
import { applicationSettings } from '@/lib/applications/settings';
import { relId } from '@/payload/rel';
import type { Application, Order, Payment } from '@/payload-types';

import { sendStaffAlert } from './notify';
import { confirmOrder, lockOrder, lockShows, orderApplications, queueFollowUps, releaseHold } from './orders';
import { atPaidPrice } from './prices';
import { paymentProvider } from './providers';
import { afterOrderRefund, refundAutomatically, refundedOf, refundRows } from './refunds';
import { sameTarget } from './target';
import { movesForward, type ProviderStatus, paidOrLater } from './types';

type Effect =
  | { type: 'paid'; orderId: number }
  | { type: 'mismatch'; orderId: number; providerPaymentId: string; expected: number; got: number }
  | { type: 'refund'; why: 'late'; orderId: number; paymentId: number; amount: number }
  | { type: 'secondPayment'; orderId: number; label: string; providerPaymentId: string; amount: number }
  | { type: 'paidAfterChange'; orderId: number; label: string; amount: number }
  | { type: 'refundedOutside'; order: Order; full: boolean; amount: number };

const LOG_KEEP = 30;

/**
 * Applies the provider's current state of a payment. Idempotent: the same id any number of times
 * has one effect. Returns what happened.
 */
export async function applyPaymentUpdate(
  payload: Payload,
  providerPaymentId: string,
  source: string,
  now = new Date(),
): Promise<'unknown' | 'unchanged' | 'updated'> {
  const found = await payload.find({
    collection: 'payments',
    where: { providerPaymentId: { equals: providerPaymentId } },
    depth: 0,
    limit: 1,
  });
  const known = found.docs[0];
  const provider = paymentProvider();
  if (!known || known.provider !== provider.name) return 'unknown';
  const truth = await provider.getPayment(providerPaymentId);

  const effects: Effect[] = [];
  const changed = await inTransaction(payload, async (req) => {
    const order = await lockOrder(req, relId(known.order) ?? 0);
    const payment = await payload.findByID({ collection: 'payments', id: known.id, depth: 0, req });
    const from = payment.status as ProviderStatus;
    const log = [
      ...(payment.log ?? []).map(({ at, source, status, note }) => ({ at, source, status, note })),
      { at: now.toISOString(), source, status: truth.status },
    ].slice(-LOG_KEEP);
    // refunded in the provider's dashboard: more than our rows say (ours are written first)
    const outside = paidOrLater(from) ? truth.amountRefunded - refundedOf(payment) : 0;
    if (!movesForward(from, truth.status) && outside <= 0) {
      await payload.update({ collection: 'payments', id: payment.id, data: { log }, req });
      return false;
    }
    await payload.update({
      collection: 'payments',
      id: payment.id,
      data: {
        status: movesForward(from, truth.status) ? truth.status : from,
        paidAt: truth.paidAt?.toISOString() ?? payment.paidAt,
        raw: truth.raw as Payment['raw'],
        log,
        ...(outside > 0
          ? {
              refunds: [
                ...refundRows(payment),
                { amount: outside, at: now.toISOString(), note: 'a fizetési szolgáltató felületén' },
              ],
            }
          : {}),
      },
      req,
    });
    if (outside > 0) {
      // the order follows (a refund of a second payment of a paid order leaves it as it is)
      if (order.status === 'paid' || order.status === 'partially_refunded') {
        const full = truth.amountRefunded >= truth.amount;
        await payload.update({
          collection: 'orders',
          id: order.id,
          data: { status: full ? 'refunded' : 'partially_refunded' },
          req,
        });
        effects.push({ type: 'refundedOutside', order, full, amount: outside });
      }
      return true;
    }
    // only the first time a payment counts as paid does anything follow
    if (!paidOrLater(truth.status) || paidOrLater(from)) return true;

    // checked against what this payment was started for: the order's price may have changed since
    if (truth.amount !== payment.amount) {
      effects.push({
        type: 'mismatch',
        orderId: order.id,
        providerPaymentId,
        expected: payment.amount,
        got: truth.amount,
      });
      return true;
    }
    if (order.status === 'paid') {
      // the order was already paid by another of its payments (hardly ever): nothing automatic —
      // staff are told and decide (a refund, if any, is theirs)
      effects.push({
        type: 'secondPayment',
        orderId: order.id,
        label: order.label,
        providerPaymentId,
        amount: truth.amount,
      });
      return true;
    }
    if (await mayKeepPlace(req, order, now)) {
      // a show's order given up for another ("Módosítani szeretném") and paid after all: kept (paid is
      // paid), but staff are told — they may have two bookings now
      const changed = await changedShowOrder(req, order);
      await confirmOrder(req, await atPaidPrice(req, order, payment));
      effects.push({ type: 'paid', orderId: order.id });
      if (changed)
        effects.push({ type: 'paidAfterChange', orderId: order.id, label: order.label, amount: truth.amount });
    } else {
      await releaseHold(req, order, 'A fizetés a foglalási idő után érkezett; a hely közben betelt.');
      effects.push({ type: 'refund', why: 'late', orderId: order.id, paymentId: payment.id, amount: truth.amount });
    }
    return true;
  });

  for (const e of effects) await runEffect(payload, e);
  return changed ? 'updated' : 'unchanged';
}

/**
 * Can the paid applications have their places? Within the hold, yes. After the hold ran out (late
 * payment), only if a place is still free and the person hasn't signed up for it again — for all
 * of them (two shows bought together are kept or refunded together).
 */
async function mayKeepPlace(req: PayloadRequest, order: Order, now: Date): Promise<boolean> {
  const all = await orderApplications(req.payload, order, req);
  if (!all.length) return false;
  await lockShows(
    req,
    all.map((a) => relId(a.show)),
  );
  for (const a of all) if (!(await mayKeep(req, a, now))) return false;
  return true;
}

async function mayKeep(req: PayloadRequest, a: Application, now: Date): Promise<boolean> {
  if (a.status === 'held' && a.holdUntil && new Date(a.holdUntil) > now) return true;
  if (a.status !== 'held' && a.status !== 'cancelled') return false;
  // a show: more tickets may be bought any time, so another booking (or a newer order that replaced
  // this one) doesn't make it a duplicate — paid is paid: kept while a place is free
  if (a.kind === 'show') return fits(req, a, a.id);
  const again = await req.payload.count({
    collection: 'applications',
    where: {
      and: [
        { user: { equals: relId(a.user) } },
        sameTarget(a),
        { status: { in: ['held', 'registered'] } },
        { id: { not_equals: a.id } },
      ],
    },
    req,
  });
  if (again.totalDocs) return false;
  return fits(req, a, a.id);
}

/** A cancelled show booking of the order whose person has another booking for that show (held or made). */
async function changedShowOrder(req: PayloadRequest, order: Order): Promise<boolean> {
  for (const a of await orderApplications(req.payload, order, req)) {
    if (a.kind !== 'show' || a.status !== 'cancelled' || !relId(a.show)) continue;
    const { totalDocs } = await req.payload.count({
      collection: 'applications',
      where: {
        and: [
          { user: { equals: relId(a.user) } },
          { show: { equals: relId(a.show) } },
          { status: { in: ['held', 'registered'] } },
          { id: { not_equals: a.id } },
        ],
      },
      req,
    });
    if (totalDocs > 0) return true;
  }
  return false;
}

async function runEffect(payload: Payload, e: Effect) {
  switch (e.type) {
    case 'paid':
      return queueFollowUps(payload, e.orderId);
    case 'mismatch':
      return sendStaffAlert(payload, await applicationSettings(payload), 'eltérő fizetett összeg', [
        `A ${e.providerPaymentId} fizetés ${e.got} Ft-ról szól, a rendelés (#${e.orderId}) ${e.expected} Ft. A jelentkezést nem véglegesítettük.`,
        'Nézd meg a fizetést a szolgáltató felületén és a Rendelések között.',
      ]);
    case 'refundedOutside':
      return afterOrderRefund(payload, e.order, { full: e.full, amount: e.amount, where: 'dashboard' });
    case 'refund':
      return refundAutomatically(payload, e.orderId, e.paymentId, e.amount);
    case 'paidAfterChange':
      return sendStaffAlert(payload, await applicationSettings(payload), 'módosított rendelés mégis kifizetve', [
        `A rendelés #${e.orderId} (${e.label}) helyett a vásárló újat indított („Módosítani szeretném”), de a régi fizetése is beérkezett (${e.amount} Ft). Mindkét foglalása érvényes.`,
        'Nem utaltuk vissza automatikusan. Ha nem kéri mindkettőt, a Rendelések között térítsd vissza az egyiket.',
      ]);
    case 'secondPayment':
      return sendStaffAlert(payload, await applicationSettings(payload), 'egy rendelés kétszer kifizetve', [
        `A rendelés #${e.orderId} (${e.label}) már ki volt fizetve, és most egy másik fizetése is beérkezett (${e.providerPaymentId}, ${e.amount} Ft).`,
        'Nem utaltuk vissza automatikusan. Nézd meg a Rendelések között; ha valóban kétszer fizetett, a második fizetést a fizetési szolgáltató felületén térítsd vissza.',
      ]);
  }
}
