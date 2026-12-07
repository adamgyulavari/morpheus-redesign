/**
 * "Itt ülsz": the whole hall, small, its seats faint and the ticket's seat marked — on the ticket
 * page, to find the way in. No interaction, no client code.
 */
import { type SeatMap, themeOf } from '@/lib/seating';

export default function SeatSpot({
  map,
  seat,
  label,
  stage,
}: {
  map: SeatMap;
  seat?: string;
  /** Read out for the picture (the seat in words). */
  label: string;
  stage: string;
}) {
  const theme = themeOf(map);
  const size = map.seatSize ?? 22;
  const mine = map.seats.find((s) => s.id === seat);
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${map.width} ${map.height}`} className="block h-auto w-full">
      {(map.shapes ?? [])
        .filter((s) => s.kind === 'stage')
        .map((s) => {
          // a band at the front of the stage's area (as on the picker's map)
          const h = Math.min(s.h, 44);
          return (
            <g key={`${s.x}-${s.y}`}>
              <rect x={s.x} y={s.y + s.h - h} width={s.w} height={h} rx={14} fill={theme.stage} />
              <text
                x={s.x + s.w / 2}
                y={s.y + s.h - h / 2}
                dominantBaseline="central"
                textAnchor="middle"
                fontSize={20}
                fontWeight={600}
                letterSpacing="0.14em"
                fill={theme.stageText}
              >
                {stage.toUpperCase()}
              </text>
            </g>
          );
        })}
      {map.seats.map((s) => (
        <rect key={s.id} x={s.x} y={s.y} width={size} height={size} rx={6} fill={theme.unavailableStripe} />
      ))}
      {mine && (
        <>
          <circle cx={mine.x + size / 2} cy={mine.y + size / 2} r={size * 1.6} fill={theme.selected} opacity={0.18} />
          <rect x={mine.x - 2} y={mine.y - 2} width={size + 4} height={size + 4} rx={7} fill={theme.selected} />
        </>
      )}
    </svg>
  );
}
