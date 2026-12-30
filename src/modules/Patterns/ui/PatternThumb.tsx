/**
 * Патерн картинкою: ті самі рядки й долі, що в такті редактора, лише дрібно.
 * Такти патерна — підряд, між ними риска. Ширину дає місце, де стоїть.
 */
import { kitOf } from "#modules/SongDocument/editor/staff/kits";
import { CELL, CELL_SHADE, GRID_STEP, INK, shadedParts } from "#modules/SongDocument/editor/staff/shared";
import { staffBarTicks, staffBeatTicks } from "#modules/SongDocument/model/staff";
import type { PatternDraft } from "../domain/pattern";

/** Висота рядка удару в одиницях малюнка; ширина — тіки. */
const ROW = 10;

export function PatternThumb({ pattern, className }: { pattern: Omit<PatternDraft, "name">; className?: string }) {
  const { voices } = kitOf(pattern.instrument)!;
  const ticks = staffBarTicks(pattern.timeSignature);
  const shades = shadedParts(ticks, staffBeatTicks(pattern.timeSignature));
  const [width, height] = [ticks * pattern.bars.length, voices.length * ROW];
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className={className} aria-hidden>
      <rect width={width} height={height} fill={CELL} />
      {pattern.bars.map((bar, i) => (
        <g key={i} transform={`translate(${i * ticks} 0)`}>
          {shades.map(({ from, to }) => (
            <rect key={from} x={from} width={to - from} height={height} fill={CELL_SHADE} />
          ))}
          {i > 0 && <line y2={height} stroke={INK} vectorEffect="non-scaling-stroke" />}
          {bar.notes.map((n) => {
            const row = voices.findIndex((v) => v.line === n.line);
            return row < 0 ? null : <rect key={`${n.time}/${n.line}`} x={n.time} y={row * ROW + 1} width={GRID_STEP} height={ROW - 2} fill={INK} />;
          })}
        </g>
      ))}
    </svg>
  );
}
