import { notFound, redirect } from 'next/navigation';

import AccountShell from '@/components/account/AccountShell';
import { accountMetadata } from '@/components/account/meta';
import LateSeats from '@/components/seating/LateSeats';
import { bookingWithoutSeats } from '@/lib/applications/late-seats';
import { seatState } from '@/lib/applications/seats';
import { showInfo } from '@/lib/applications/shows';
import { payloadClient, requireUser } from '@/lib/auth';
import { getUi } from '@/lib/data';
import { fill } from '@/lib/format';

// per visitor, never cached
export const dynamic = 'force-dynamic';

export const generateMetadata = async () => accountMetadata((await getUi()).seating.lateTitle);

type Props = { params: Promise<{ uid: string }> };

/**
 * /fiokom/jegyek/<uid>/helyek: paid after the hold ran out and some seats went meanwhile — new
 * seats for the tickets without one (lib/applications/late-seats). Done (or nothing missing): the tickets.
 */
export default async function LateSeatsPage({ params }: Props) {
  const { uid } = await params;
  const user = await requireUser(`/fiokom/jegyek/${uid}/helyek`);
  const payload = await payloadClient();
  const found = await bookingWithoutSeats(payload, uid, user.id);
  if (!found) redirect(`/fiokom/jegyek/${uid}`);
  const { a, show, seating, missing, kept, total } = found;
  // its own seats are free to choose again (all of them: the party can move to sit together)
  const state = await seatState(payload, show, [a.id]);
  if (!state || !show.code) notFound();
  const ui = await getUi();
  const info = showInfo(show);

  return (
    <AccountShell eyebrow={ui.seating.lateTitle} heading={`*${info.title}*`} wide>
      <p className="text-[16px] text-ink2">
        {info.when}
        {info.place && ` · ${info.place}`}
      </p>
      <p className="max-w-[62ch] text-[16px] text-ink2">{fill(ui.seating.lateText, { count: String(missing) })}</p>
      <LateSeats uid={uid} map={seating.map} unavailable={state.unavailable} count={total} kept={kept} />
    </AccountShell>
  );
}
