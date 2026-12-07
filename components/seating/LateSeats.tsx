'use client';

/**
 * Paid late, some seats gone: all the booking's seats chosen again (its kept ones offered first, so
 * the party can still sit together), then back to the tickets.
 */
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

import { useUi } from '@/components/UiStrings';
import { lateSeatStateAction, lateSeatsAction } from '@/lib/payments/seat-actions';
import type { SeatMap } from '@/lib/seating';

import SeatPicker from './SeatPicker';

type Props = { uid: string; map: SeatMap; unavailable: string[]; count: number; kept: string[] };

export default function LateSeats({ uid, map, unavailable, count, kept }: Props) {
  const { seating: t } = useUi();
  const router = useRouter();
  const refresh = useCallback(async () => (await lateSeatStateAction(uid))?.unavailable ?? null, [uid]);
  const save = async (seats: string[]) => {
    const r = await lateSeatsAction(uid, seats);
    if (!r.ok) return { error: r.error, taken: r.taken };
    router.push(`/fiokom/jegyek/${uid}`);
    router.refresh();
    return undefined;
  };
  return (
    <SeatPicker
      map={map}
      unavailable={unavailable}
      initial={kept}
      max={count}
      fixed={count}
      price={0}
      onNext={save}
      refresh={refresh}
      nextLabel={t.lateSave}
    />
  );
}
