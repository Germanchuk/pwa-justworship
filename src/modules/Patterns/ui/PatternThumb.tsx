/**
 * Патерн картинкою: ті самі рядки, долі й знаки, що в такті редактора, лише
 * дрібно. Такти патерна — підряд, між ними риска. Розмір дає місце, де стоїть.
 */
import { cn } from "@/lib/utils";
import { kitOf } from "#modules/SongDocument/editor/staff/kits";
import { CELL, CELL_SHADE, GRID_STEP, INK, shadedParts } from "#modules/SongDocument/editor/staff/shared";
import { StrokeGlyph } from "#modules/SongDocument/editor/staff/StrokeGlyph";
import { staffBarTicks, staffBeatTicks } from "#modules/SongDocument/model/staff";
import type { PatternDraft } from "../domain/pattern";

const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;

export function PatternThumb({ pattern, className }: { pattern: Omit<PatternDraft, "name">; className?: string }) {
  const { voices, strokes } = kitOf(pattern.instrument)!;
  const ticks = staffBarTicks(pattern.timeSignature);
  const shades = shadedParts(ticks, staffBeatTicks(pattern.timeSignature));
  return (
    <div aria-hidden className={cn("flex overflow-hidden", className)} style={{ background: CELL }}>
      {pattern.bars.map((bar, i) => (
        <div key={i} className="relative h-full flex-1" style={{ borderLeft: i ? `1px solid ${INK}` : undefined }}>
          {shades.map(({ from, to }) => (
            <div key={from} className="absolute inset-y-0" style={{ left: percent(from, ticks), width: percent(to - from, ticks), background: CELL_SHADE }} />
          ))}
          {bar.notes.map((n) => {
            const place = { left: percent(n.time, ticks), width: percent(GRID_STEP, ticks) };
            const stroke = strokes?.find((s) => s.line === n.line)?.stroke;
            const row = voices.findIndex((v) => v.line === n.line);
            if (stroke)
              return (
                // Не вужче за вістря: перша стрілка не ховається за край.
                <div key={`${n.time}/${n.line}`} className="absolute inset-y-0.5 min-w-[7px]" style={place}>
                  <StrokeGlyph stroke={stroke} size={7} />
                </div>
              );
            return row < 0 ? null : (
              <div key={`${n.time}/${n.line}`} className="absolute" style={{ ...place, top: percent(row + 0.1, voices.length), height: percent(0.8, voices.length), background: INK }} />
            );
          })}
        </div>
      ))}
    </div>
  );
}
