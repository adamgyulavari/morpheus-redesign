/**
 * "Innen látod a színpadot": a sketch of the stage as seen from the chosen seats — smaller and
 * lower the further back, turned (its far end smaller) when seen from the side, from above on the balcony, heads in front
 * for the rows ahead. A hint, not a photo: the caption says it in words.
 */

import { fill } from '@/lib/format';
import type { PreparedMap } from '@/lib/seating';
import { viewFrom } from '@/lib/seating';

type Texts = {
  view: string;
  viewFront: string;
  viewRows: string;
  viewBalcony: string;
  viewSide: string;
  viewClose: string;
};

const W = 360;
const H = 168;

/**
 * How wide the stage looks, as a share of the view, by how far back the seat is (0: the front row,
 * 1: the back row; the balcony counts as the back). Not to scale: a little wider than the view at
 * the front, filling it from a tenth of the way back, never under half.
 */
const SHARE_BY_DEPTH: [depth: number, share: number][] = [
  [0, 1.15],
  [0.1, 1],
  [0.5, 0.8],
  [0.9, 0.6],
  [1, 0.5],
];
const stageShare = (depth: number) => {
  const d = Math.max(0, Math.min(1, depth));
  for (let i = 1; i < SHARE_BY_DEPTH.length; i++) {
    const [d0, s0] = SHARE_BY_DEPTH[i - 1] as [number, number];
    const [d1, s1] = SHARE_BY_DEPTH[i] as [number, number];
    if (d <= d1) return s0 + ((d - d0) / (d1 - d0)) * (s1 - s0);
  }
  return 0.5;
};
/** Seen from the side, the stage turns (its far end smaller) by up to this many degrees. */
const MAX_TURN = 32;

export default function StageView({ p, seats, texts }: { p: PreparedMap; seats: string[]; texts: Texts }) {
  const v = viewFrom(p, seats);
  const share = stageShare(v ? v.distance : 0.3);
  const openW = Math.round(W * share);
  const openH = Math.round(openW * 0.42);
  // off to the side: the stage sits off the middle of the view, more so the closer it is
  // looked at, so in the middle of the view; from the side it is turned, its far end smaller
  const cx = W / 2;
  const turn = -(v?.side ?? 0) * MAX_TURN;
  // close: the stage floor at eye level, looking up; further: lower in the view; the balcony looks down
  const horizon = v?.balcony ? 70 : Math.round(150 - 40 * Math.min(1, 1 / share));
  const openL = Math.round(cx - openW / 2);
  const openT = horizon - openH;
  const floorW = Math.round(openW * 1.18);
  const floorH = Math.round(openW * (v?.balcony ? 0.3 : 0.08));
  const ahead = v && !v.balcony ? Math.min(v.rowsAhead, 3) : 0;
  const heads: { x: number; y: number; w: number; h: number }[] = [];
  for (let r = 0; r < ahead; r++) {
    const size = 36 + (ahead - 1 - r) * 11;
    for (let i = -4; i <= 4; i++)
      heads.push({
        x: Math.round(W / 2 + i * size * 1.25 - size / 2 + (r % 2) * size * 0.6),
        y: H - Math.round(size * 0.55) - (ahead - 1 - r) * 6,
        w: size,
        h: Math.round(size * 1.15),
      });
  }
  const caption = !v
    ? ''
    : v.balcony
      ? texts.viewBalcony
      : (v.rowsAhead === 0 ? texts.viewFront : fill(texts.viewRows, { count: String(v.rowsAhead) })) +
        (Math.abs(v.side) > 0.45 ? `, ${texts.viewSide}` : '') +
        (share > 1 ? `. ${texts.viewClose}` : '');
  const ease = 'transition-all duration-300 ease-out';

  return (
    <figure className="m-0 flex flex-col gap-2">
      <div
        aria-hidden="true"
        className="relative h-[168px] overflow-hidden rounded-[20px]"
        style={{ background: 'radial-gradient(120% 90% at 50% 30%, #123e43 0%, #081f22 70%)' }}
      >
        <div className="absolute left-1/2 top-0 h-full -translate-x-1/2" style={{ width: W }}>
          <div
            className={`absolute inset-0 ${ease}`}
            style={{ transform: `perspective(520px) rotateY(${turn}deg)`, transformOrigin: `50% ${horizon}px` }}
          >
            <div
              className={`absolute rounded-t-[10px] bg-[#050f11] ${ease}`}
              style={{ left: openL - 10, top: openT - 12, width: openW + 20, height: openH + 12 }}
            />
            <div
              className={`absolute overflow-hidden ${ease}`}
              style={{
                left: openL,
                top: openT,
                width: openW,
                height: openH,
                background: 'linear-gradient(#5a3a1e, #f2c46a 75%, #ffe3a3)',
              }}
            >
              <span
                className="absolute inset-y-0 left-0 w-[13%]"
                style={{ background: 'linear-gradient(90deg, #6e2814, #b8472a 70%, #8a3a1f)' }}
              />
              <span
                className="absolute inset-y-0 right-0 w-[13%]"
                style={{ background: 'linear-gradient(270deg, #6e2814, #b8472a 70%, #8a3a1f)' }}
              />
              <span
                className="absolute inset-x-0 top-0 h-[16%]"
                style={{ background: 'linear-gradient(#6e2814, #b8472a)' }}
              />
            </div>
            <div
              className={`absolute ${ease}`}
              style={{
                left: Math.round(cx - floorW / 2),
                top: horizon,
                width: floorW,
                height: floorH,
                background: 'linear-gradient(#c98a3a, #5a3a1e)',
                clipPath: 'polygon(6% 0, 94% 0, 100% 100%, 0 100%)',
              }}
            />
          </div>
          {heads.map((h) => (
            <span
              key={`${h.x}-${h.y}`}
              className={`absolute bg-[#020708] ${ease}`}
              style={{
                left: h.x,
                top: h.y,
                width: h.w,
                height: h.h,
                borderRadius: '50% 50% 38% 38% / 60% 60% 40% 40%',
              }}
            />
          ))}
        </div>
      </div>
      <figcaption className="text-[14px] leading-snug text-ink2">
        <strong className="text-ink">{texts.view}.</strong> {caption}
      </figcaption>
    </figure>
  );
}
