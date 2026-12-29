/**
 * Такт ударних у редакторі ударних (`SONG-156`, `SONG-157`) — сітка кроків, як
 * у драм-машині (скрін Германа 2026-12-13, Channel rack FL Studio): рядок на
 * кожен удар набору (`kits.ts`), стовпчик на кожну 1/32; удар — темна
 * клітинка. Тривалостей немає: ударні — ваншоти. Кожна друга доля — темнішими
 * клітинками, щоб око ловило, де в такті удар. Ліворуч — короткі назви ударів,
 * як назви струн у табів.
 *
 *   Х  ┤▮▯▯▯▮▯▯▯▮░░░▮░░░▮▯▯▯▮▯▯▯▮░░░▮░░░│
 *   Р  ┤▯▯▯▯▯▯▯▯▮░░░░░░░▯▯▯▯▯▯▯▯▮░░░░░░░│
 *   Т1 ┤▯▯▯▯▯▯▯▯░░░░░░░░▯▯▯▯▯▯▯▯░░░░▮░░░│
 *   Т2 ┤▯▯▯▯▯▯▯▯░░░░░░░░▯▯▯▯▯▯▯▯░░░░░░▮░│
 *   Б  ┤▮▯▯▯▯▯▯▯░░░░░░░░▮▯▯▯▯▯▯▯░░░░░░░░│
 *
 * Удар не на початку клітинки (тріоль, записана до 2.16, чи смуга з іншим
 * кроком) показаний у клітинці, куди припадає. Решта — як у такті табів
 * (`TabStaff`): курсор-стовпчик (тут — завжди на одну клітинку), знаки повтору,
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
import { cn } from "@/lib/utils";
import { snapTime, type StaffColumn } from "../../model";
import type { Kit } from "./kits";
import { RepeatSign } from "./parts";
import { barWidth, CELL, CELL_SHADE, CURSOR, GRID_STEP, GUT, INK, NEEDLE_LEFT, PAPER, SELECTED_BLEED, shadedParts, useLongPress, w, x } from "./shared";

/** Верх сітки (над нею — лінійка з номером такту), висота рядка удару з швом, поле під сіткою. */
const TOP = 22;
const ROW = 17;
const SEAM = 2;
const BOTTOM = 6;

type Props = {
  kit: Kit;
  /** Номер такту в пісні: «3», неповний — «3.4». */
  label: string;
  /** Тіків у цьому такті (останній буває коротший) і в повному. */
  ticks: number;
  perBar: number;
  beat: number;
  /** Колонки такту, час — від початку такту. */
  columns: readonly StaffColumn[];
  /** Курсор у цьому такті: початок клітинки від початку такту. */
  cursor: number | null;
  repeats?: { start: boolean; end: boolean };
  /** Правка: тап — курсор на клітинку під пальцем (час її початку від початку такту). */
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

export const DrumGrid = memo(function DrumGrid({ kit, label, ticks, perBar, beat, columns, cursor, repeats, onPick, start, onStart, selected, onSelect, selecting }: Props) {
  const press = useLongPress(onSelect);
  const rows = kit.voices.length;
  const gridH = rows * ROW;
  const rowOf = (line: number) => kit.voices.findIndex((v) => v.line === line);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (press.fired()) return; // довгий тап — це виділення
    if (selecting && onSelect) return onSelect();
    const r = e.currentTarget.getBoundingClientRect();
    const time = Math.max(0, ((e.clientX - r.left - GUT) / (r.width - GUT)) * ticks);
    if (!onPick || e.clientY < r.top + TOP) onStart(time);
    else onPick(snapTime(time, GRID_STEP, ticks));
  };

  const grid = { left: x(0, ticks), width: w(ticks, ticks), top: TOP, height: gridH };
  return (
    <div
      className="relative select-none [-webkit-touch-callout:none]"
      style={{ height: TOP + gridH + BOTTOM, width: barWidth(ticks, perBar), cursor: "pointer" }}
      onClick={onClick}
      {...press.handlers}
    >
      <div aria-hidden className="absolute" style={{ ...grid, background: CELL }} />
      {shadedParts(ticks, beat).map(({ from, to }) => (
        <div key={from} aria-hidden data-staff-shade="" className="absolute" style={{ left: x(from, ticks), width: w(to - from, ticks), top: TOP, height: gridH, background: CELL_SHADE }} />
      ))}
      {cursor !== null && (
        <div
          data-staff-cursor=""
          aria-hidden
          className="absolute rounded-[2px]"
          style={{ left: x(cursor, ticks), width: w(GRID_STEP, ticks), top: 0, bottom: 2, background: CURSOR, scrollMarginTop: 110, scrollMarginBottom: 12 }}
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
      <div aria-hidden className="absolute" style={{ ...grid, top: TOP - 6, height: 6, backgroundImage: `repeating-linear-gradient(to right, rgb(120 113 108 / 0.6) 0 1px, transparent 1px ${(100 * beat) / ticks}%)` }} />
      <span className={cn("absolute text-[10px] leading-none", selected ? "font-bold text-blue-600" : "text-slate-400")} style={{ left: GUT + 3, top: 4 }}>
        {label}
      </span>
      {kit.voices.map((v, i) => (
        <span key={v.line} className="absolute text-center font-mono text-[9px] leading-none text-stone-500" style={{ left: 0, width: GUT - 2, top: TOP + i * ROW + SEAM + (ROW - SEAM) / 2 - 4 }}>
          {v.short}
        </span>
      ))}
      <div className="absolute w-px bg-stone-500" style={{ left: GUT, top: TOP, height: gridH }} />
      <div className="absolute right-0 w-px bg-stone-500" style={{ top: TOP, height: gridH }} />
      {repeats?.start && <RepeatSign side="start" top={TOP} height={gridH} dots={dots(rows)} />}
      {repeats?.end && <RepeatSign side="end" top={TOP} height={gridH} dots={dots(rows)} />}
      {columns.flatMap((c) => {
        const cell = Math.floor(c.time / GRID_STEP) * GRID_STEP;
        return c.notes.map((n) => {
          const row = rowOf(n.line);
          if (row < 0) return null;
          return (
            <div
              key={n.key}
              aria-hidden
              data-staff-hit=""
              className="absolute rounded-[2px]"
              style={{ left: x(cell, ticks, 1), width: `calc(${w(GRID_STEP, ticks)} - 1px)`, top: TOP + row * ROW + SEAM, height: ROW - SEAM, background: INK }}
            />
          );
        });
      })}
      {start !== null && (
        // Прапорець угорі відрізняє лінію старту від голки.
        <div data-start-line="" aria-hidden className="pointer-events-none absolute w-[2px] -translate-x-1/2 bg-red-600" style={{ left: x(start, ticks), top: 4, height: TOP - 4 + gridH }}>
          <div className="absolute top-0 left-1/2 -translate-x-1/2 border-x-[6px] border-t-[9px] border-x-transparent border-t-red-600" />
        </div>
      )}
      {/* Голка — `left` їй ставить програвач: на початку клітинки, що звучить, далі крізь неї. */}
      <div data-needle="" aria-hidden className="absolute hidden w-[2px] -translate-x-1/2 rounded-full bg-red-500" style={{ left: NEEDLE_LEFT, top: TOP - 6, height: gridH + 12 }} />
      {/* Виділення — накладкою поверх, з множенням (тонує й клітинки), від краю до краю екрана. */}
      {selected && <div aria-hidden data-staff-selected="" className="pointer-events-none absolute inset-0 mix-blend-multiply" style={SELECTED_BLEED} />}
    </div>
  );
});

/** Крапки знака повтору — посередині другого й передостаннього рядка. */
const dots = (rows: number) => [TOP + ROW + SEAM + (ROW - SEAM) / 2, TOP + (rows - 2) * ROW + SEAM + (ROW - SEAM) / 2];
