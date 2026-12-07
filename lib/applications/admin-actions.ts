'use server';

/**
 * The admin's application actions (the participant panel on a workshop session, the buttons on an
 * application). Staff only.
 */

import { getCurrentUser, payloadClient } from '@/lib/auth';
import { todayInBudapest } from '@/lib/dates';
import { errorMessage } from '@/lib/rooms/server';
import { userIsStaffOrAdmin } from '@/payload/access';
import type { User } from '@/payload-types';
import { type ImportResult, importGroups, parseImportFile, planGroups } from './group-import';
import { changeBlocked } from './seats';
import {
  type ApplicantInput,
  addParticipant,
  type Decision,
  dashboard,
  decide,
  messageParticipants,
  participants,
} from './server';
import { giveComplimentaryTickets, showTicketList } from './show-bookings';

type Result = { ok: true; message?: string } | { ok: false; reason: string };
const denied = { ok: false as const, reason: 'Ehhez munkatársi jogosultság kell.' };

async function staff(): Promise<User | null> {
  const user = await getCurrentUser();
  return user && userIsStaffOrAdmin(user) ? user : null;
}
const done = (r: { ok: boolean; reason?: string }, message?: string): Result => {
  if (!r.ok) return { ok: false, reason: r.reason ?? 'Hiba történt.' };
  return { ok: true, message };
};

export async function participantList(sessionId: number) {
  if (!(await staff())) return null;
  return participants(await payloadClient(), sessionId);
}

export async function addParticipantAction(sessionId: number, input: ApplicantInput, notify: boolean): Promise<Result> {
  if (!(await staff())) return denied;
  return done(
    await addParticipant(await payloadClient(), sessionId, input, notify),
    notify ? 'Hozzáadva; a visszaigazolás elment.' : 'Hozzáadva (e-mail nem ment).',
  );
}

/** Előadások → Jegyek: Tiszteletjegy (a seated show: the seats chosen on the map). */
export async function giveComplimentaryAction(
  showId: number,
  input: ApplicantInput,
  seats: number,
  seatIds?: string[],
): Promise<Result> {
  if (!(await staff())) return denied;
  const seated = Array.isArray(seatIds) && seatIds.length > 0;
  return done(
    await giveComplimentaryTickets(await payloadClient(), {
      ...input,
      showId,
      seats: seated ? seatIds.length : seats,
      seatIds: seated ? seatIds : undefined,
    }),
    'Tiszteletjegy kiadva; a jegyek e-mailben elmentek.',
  );
}

/** Előadások → Jegyek, the map: seats blocked (not for sale) or let go. */
export async function blockSeatsAction(showId: number, seats: string[], note: string): Promise<Result> {
  if (!(await staff())) return denied;
  try {
    await changeBlocked(await payloadClient(), showId, { block: seats, note });
    return { ok: true, message: `${seats.length} szék zárolva.` };
  } catch (err) {
    return { ok: false, reason: errorMessage(err) };
  }
}

export async function unblockSeatsAction(showId: number, seats: string[]): Promise<Result> {
  if (!(await staff())) return denied;
  try {
    await changeBlocked(await payloadClient(), showId, { unblock: seats });
    return { ok: true, message: `${seats.length} szék újra eladható.` };
  } catch (err) {
    return { ok: false, reason: errorMessage(err) };
  }
}

export async function messageParticipantsAction(sessionId: number, subject: string, message: string): Promise<Result> {
  if (!(await staff())) return denied;
  const r = await messageParticipants(await payloadClient(), sessionId, subject, message);
  return r.ok ? { ok: true, message: `Elküldve ${r.sent} résztvevőnek.` } : r;
}

export async function dashboardData() {
  if (!(await staff())) return null;
  const payload = await payloadClient();
  return dashboard(payload);
}

/** Előadások → Jegyek: one show's bookings and tickets. */
export async function showTicketsData(showId: number) {
  if (!(await staff())) return null;
  return showTicketList(await payloadClient(), showId);
}

/** The dashboard dialog's one button: payment fields, then the decision (lib/applications/server decide). */
export async function decideAction(
  id: number,
  input: { decision: Decision; paid?: boolean; paymentNote?: string; groupId?: number | null; notify: boolean },
): Promise<Result> {
  const user = await staff();
  if (!user) return denied;
  const r = await decide(await payloadClient(), user, id, input);
  return r.ok ? { ok: true, message: r.message } : r;
}

/** Csoportok → Importálás fájlból: `dryRun` only says what would happen. */
export async function importGroupsAction(
  text: string,
  o: { roomIds: number[]; email: boolean; dryRun: boolean },
): Promise<{ ok: true; result: ImportResult } | { ok: false; reason: string }> {
  if (!(await staff())) return denied;
  const file = parseImportFile(text);
  if (typeof file === 'string') return { ok: false, reason: file };
  if (!o.roomIds.length) return { ok: false, reason: 'Válassz termet az órarendhez.' };
  try {
    return { ok: true, result: await importGroups(await payloadClient(), planGroups(file, todayInBudapest()), o) };
  } catch (err) {
    return { ok: false, reason: errorMessage(err) };
  }
}
