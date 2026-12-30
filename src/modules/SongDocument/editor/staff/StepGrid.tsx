/**
 * Такт сіткою кроків — ударних (`SONG-156`, `SONG-157`) і гітари (`SONG-209`),
 * як у драм-машині (скрін Германа 2026-12-13, Channel rack FL Studio): рядок на
 * кожен удар набору чи струну (`kits.ts`), стовпчик на кожну 1/32; удар —
 * темна клітинка. Тривалостей немає: ударні — ваншоти. Кожна друга доля —
 * темнішими клітинками, щоб око ловило, де в такті удар. Ліворуч — короткі
 * назви ударів, як назви струн у табів.
 *
 *   Х  ┤▮▯▯▯▮▯▯▯▮░░░▮░░░▮▯▯▯▮▯▯▯▮░░░▮░░░│
 *   Р  ┤▯▯▯▯▯▯▯▯▮░░░░░░░▯▯▯▯▯▯▯▯▮░░░░░░░│
 *   Т1 ┤▯▯▯▯▯▯▯▯░░░░░░░░▯▯▯▯▯▯▯▯░░░░▮░░░│
 *   Т2 ┤▯▯▯▯▯▯▯▯░░░░░░░░▯▯▯▯▯▯▯▯░░░░░░▮░│
 *   Б  ┤▮▯▯▯▯▯▯▯░░░░░░░░▮▯▯▯▯▯▯▯░░░░░░░░│
 *
 * У гітари над сіткою — акорди такту, у клітинці щипка — лад, який дає акорд, а
 * удар по всіх струнах — стрілка на всю висоту:
 *
 *      Am              F
 *   1 ┤▯▯▯▯▯▯▯▯░░░░░░░░▯▯▯▯▯▯▯▯░░░▲░░░░│
 *   2 ┤▯▯▯▯▯▯▯▯░░░░░░░░▯▯▯▯▯▯▯▯░░░┃░░░░│
 *   3 ┤▯▯▯▯2▯▯▯░░░░░░░░▯▯▯▯▯▯▯▯░░░┃░░░░│
 *   4 ┤▯▯▯▯▯▯▯▯░░░░░░░░▯▯▯▯▯▯▯▯░░░┃░░░░│
 *   5 ┤0▯▯▯▯▯▯▯░░░░░░░░▯▯▯▯▯▯▯▯░░░┃░░░░│
 *   6 ┤▯▯▯▯▯▯▯▯░░░░░░░░▯▯▯▯▯▯▯▯░░░┃░░░░│
 *
 * Удар не на початку клітинки (тріоль, записана до 2.16, чи смуга з іншим
 * кроком) показаний у клітинці, куди припадає. Решта — як у такті табів
 * (`TabStaff`): курсор-стовпчик (тут — завжди на чверть), знаки повтору,
 * довгий тап — виділити (далі, поки є виділені, — і звичайний), голка
 * програвання.
 *
 * Над сіткою — лінійка з поділками долей: дотик до неї ставить червону лінію, від
 * якої грає ▶ (`PLAY-72`); у читанні ставить її й дотик до сітки.
 *
 * Порожні клітинки — не елементи: тло з градієнтами (шви між клітинками —
 * папір); елемент — лише в ударів. Геометрія — CSS (`calc` від частки такту):
 * JS лише переводить тап у клітинку.
 */
import { memo, type MouseEvent } from "react";
import type { StaffColumn } from "../../model";
import type { GuitarChord } from "../../playback/guitarChord";
import type { Kit } from "./kits";
import { BeatRuler, RepeatSign, StartLine } from "./parts";
import { StrokeGlyph } from "./StrokeGlyph";
import { barWidth, CELL, CELL_SHADE, CURSOR, GRID_STEP, GUT, INK, NEEDLE_LEFT, PAPER, SELECTED_BLEED, shadedParts, useLongPress, w, x } from "./shared";

/** Верх сітки (над нею — лінійка з номером такту, у гітари ще й рядок акордів), висота рядка удару з швом, поле під сіткою. */
const HEAD = 22;
const CHORDS = 14;
const ROW = 17;
const SEAM = 2;
const BOTTOM = 6;

/** Акорд такту: тіки від його початку, назва й рука гітариста (`null` — акорд не розпізнано). */
export type BarChord = { from: number; to: number; name: string; hand: GuitarChord | null };

type Props = {
  kit: Kit;
  /** Номер такту в пісні: «3», неповний — «3.4». */
  label: string;
  /** Патерн користувача, упізнаний у такті (`PAT-5`), — назва над сіткою. */
  pattern?: string | null;
  /** Акорди такту — у гітари: вони дають струнам лади. */
  chords?: readonly BarChord[];
  /** Тіків у цьому такті (останній буває коротший) і в повному. */
  ticks: number;
  perBar: number;
  beat: number;
  /** Колонки такту, час — від початку такту. */
  columns: readonly StaffColumn[];
  /** Курсор у цьому такті — чверть: початок від початку такту й скільки тягнеться. */
  cursor: { time: number; span: number } | null;
  repeats?: { start: boolean; end: boolean };
  /** Правка: тап — курсор на чверть, у якій тік під пальцем. */
  onPick?: (time: number) => void;
  /** Червона лінія старту — тік такту; `null` — вона не тут. */
  start: number | null;
  /** Дотик до лінійки (у читанні — будь-де): тік під пальцем. */
  onStart: (time: number) => void;
  selected?: boolean;
  /** Довгий тап — виділити такт чи зняти; поки є виділені (`selecting`), і звичайний тап. */
  onSelect?: () => void;
  selecting?: boolean;
};

export const StepGrid = memo(function StepGrid({ kit, label, pattern, chords, ticks, perBar, beat, columns, cursor, repeats, onPick, start, onStart, selected, onSelect, selecting }: Props) {
  const press = useLongPress(onSelect);
  const rows = kit.voices.length;
  const gridH = rows * ROW;
  const top = HEAD + (chords ? CHORDS : 0);
  const rowOf = (line: number) => kit.voices.findIndex((v) => v.line === line);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (press.fired()) return; // довгий тап — це виділення
    if (selecting && onSelect) return onSelect();
    const r = e.currentTarget.getBoundingClientRect();
    const time = Math.max(0, ((e.clientX - r.left - GUT) / (r.width - GUT)) * ticks);
    if (!onPick || e.clientY < r.top + top) onStart(time);
    else onPick(time);
  };

  const grid = { left: x(0, ticks), width: w(ticks, ticks), top, height: gridH };
  return (
    <div
      className="relative select-none [-webkit-touch-callout:none]"
      style={{ height: top + gridH + BOTTOM, width: barWidth(ticks, perBar), cursor: "pointer" }}
      onClick={onClick}
      {...press.handlers}
    >
      <div aria-hidden className="absolute" style={{ ...grid, background: CELL }} />
      {shadedParts(ticks, beat).map(({ from, to }) => (
        <div key={from} aria-hidden data-staff-shade="" className="absolute" style={{ left: x(from, ticks), width: w(to - from, ticks), top, height: gridH, background: CELL_SHADE }} />
      ))}
      {cursor !== null && (
        <div
          data-staff-cursor=""
          aria-hidden
          className="absolute rounded-[2px]"
          style={{ left: x(cursor.time, ticks), width: w(cursor.span, ticks), top: 0, bottom: 2, background: CURSOR, scrollMarginTop: 110, scrollMarginBottom: 12 }}
        />
      )}
      {/* Шви між клітинками — папір: шов на початку кожної клітинки й над кожним рядком. */}
      <div
        aria-hidden
        data-staff-grid=""
        className="absolute"
        style={{
          ...grid,
          backgroundImage: `repeating-linear-gradient(to right, ${PAPER} 0 1px, transparent 1px ${(100 * GRID_STEP) / ticks}%), repeating-linear-gradient(to bottom, ${PAPER} 0 ${SEAM}px, transparent ${SEAM}px ${ROW}px)`,
        }}
      />
      <BeatRuler ticks={ticks} beat={beat} top={top} />
      <div className="absolute right-0 flex items-center gap-1.5 text-[10px] leading-none" style={{ left: GUT + 3, top: 1, height: 15 }}>
        <span className={selected ? "font-bold text-blue-600" : "text-slate-400"}>{label}</span>
        {pattern && (
          <span data-staff-pattern="" className="truncate rounded-[3px] bg-teal-700/15 px-1 py-[2.5px] font-semibold text-teal-800">
            {pattern}
          </span>
        )}
      </div>
      {chords?.map((c) => (
        <span
          key={c.from}
          data-staff-chord=""
          className="absolute truncate text-[13px] leading-none font-bold text-[#1e3a8a]"
          style={{ left: x(c.from, ticks, 2), maxWidth: w(c.to - c.from, ticks), top: HEAD - 6, height: 15 }}
        >
          {c.name}
        </span>
      ))}
      {kit.voices.map((v, i) => (
        <span key={v.line} className="absolute text-center font-mono text-[9px] leading-none text-stone-500" style={{ left: 0, width: GUT - 2, top: top + i * ROW + SEAM + (ROW - SEAM) / 2 - 4 }}>
          {v.short}
        </span>
      ))}
      <div className="absolute w-px bg-stone-500" style={{ left: GUT, top, height: gridH }} />
      <div className="absolute right-0 w-px bg-stone-500" style={{ top, height: gridH }} />
      {repeats?.start && <RepeatSign side="start" top={top} height={gridH} dots={dots(rows, top)} />}
      {repeats?.end && <RepeatSign side="end" top={top} height={gridH} dots={dots(rows, top)} />}
      {columns.flatMap((c) => {
        const cell = Math.floor(c.time / GRID_STEP) * GRID_STEP;
        const place = { left: x(cell, ticks, 1), width: `calc(${w(GRID_STEP, ticks)} - 1px)` };
        const hand = chords?.find((h) => c.time >= h.from && c.time < h.to)?.hand;
        /** Гітара без акорду мовчить — знак блідий. */
        const mute = !!chords && !hand;
        return c.notes.map((n) => {
          const stroke = kit.strokes?.find((s) => s.line === n.line)?.stroke;
          if (stroke)
            return (
              <div key={n.key} aria-hidden data-staff-hit="" className="absolute" style={{ ...place, top: top + SEAM, height: gridH - SEAM, opacity: mute && stroke !== "mute" ? 0.35 : 1 }}>
                <StrokeGlyph stroke={stroke} />
              </div>
            );
          const row = rowOf(n.line);
          if (row < 0) return null;
          return (
            <div
              key={n.key}
              aria-hidden
              data-staff-hit=""
              className="absolute flex items-center justify-center rounded-[2px] font-mono text-[11px] leading-none font-bold text-white"
              style={{ ...place, top: top + row * ROW + SEAM, height: ROW - SEAM, background: INK, opacity: mute ? 0.35 : 1 }}
            >
              {hand?.plucks[row]}
            </div>
          );
        });
      })}
      {start !== null && <StartLine at={start} ticks={ticks} height={top - 4 + gridH} />}
      {/* Голка — `left` їй ставить програвач: на початку клітинки, що звучить, далі крізь неї. */}
      <div data-needle="" aria-hidden className="absolute hidden w-[2px] -translate-x-1/2 rounded-full bg-red-500" style={{ left: NEEDLE_LEFT, top: top - 6, height: gridH + 12 }} />
      {/* Виділення — накладкою поверх, з множенням (тонує й клітинки), від краю до краю екрана. */}
      {selected && <div aria-hidden data-staff-selected="" className="pointer-events-none absolute inset-0 mix-blend-multiply" style={SELECTED_BLEED} />}
    </div>
  );
});

/** Крапки знака повтору — посередині другого й передостаннього рядка. */
const dots = (rows: number, top: number) => [top + ROW + SEAM + (ROW - SEAM) / 2, top + (rows - 2) * ROW + SEAM + (ROW - SEAM) / 2];
