/**
 * Такт табів у редакторі для Акіма (`SONG-137`, `SONG-138`) — нотний стан на
 * всю ширину, як у табулатурних редакторах: шість струн (e згори), лади на
 * лініях — кожен посередині своєї клітинки 1/32 (`SONG-154`), а скільки нота
 * звучить, видно легким фоном на її струні в усіх її клітинках (Герман
 * 2026-12-18); паузи — класичними знаками посередині (`SONG-149`), під
 * станом — ритм (штилі, ребра, крапки, тріолі й квінтолі). Над станом і на
 * ньому — прийоми нот і знаки повтору (`SONG-144`, `SONG-145`). Час іде
 * пропорційно ширині: такт — уся ширина, неповний останній — своя частка.
 *
 *   e ┤──┼──┼──┼──┼──┼──┼──┼──│
 *   B ┤─[10▒▒▒▒▒▒▒▒]──[8▒▒▒]──│   ← лад у першій клітинці, ▒ — поки звучить
 *
 * Над станом — лінійка з поділками долей: дотик до неї ставить червону лінію,
 * від якої грає ▶ (`PLAY-72`); у читанні ставить її й дотик до стану.
 *
 * Довгий тап — виділити такт чи зняти (`SONG-147`), і в читанні; поки є
 * виділені, звичайний тап теж виділяє й знімає. Голку програвання
 * (`data-needle`) показує й водить `StaffPlay`.
 *
 * Геометрія — CSS (`calc` від частки такту), без вимірів: JS лише переводить
 * тап у час такту.
 */
import { memo, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { barRhythm, snapTime, TAB_STRINGS, type StaffColumn, type TabEffect } from "../../model";
import { BarGrid, Beams, BeatRuler, RepeatSign, RestGlyph, StartLine } from "./parts";
import { barWidth, CURSOR, GRID_STEP, GUT, HIT_PX, inShade, INK, mid, NEEDLE_LEFT, PAPER, PICK, SELECTED_BLEED, SHADE, SOUND, tupletMarks, useLongPress, w, x } from "./shared";

/**
 * Висота лінійки з номером такту, крок між струнами, висота штиля. Стан щільний
 * (Герман 2026-12-12: «зменш відстань між тактами, щоб більше влазило»).
 */
const TOP = 20;
const GAP = 14;
const STEM_TOP = TOP + 5 * GAP + 5;
const STEM = 18;
/** Дотик не нижче за це — лінійка: решту над верхньою струною лишено їй самій. */
const RULER = TOP - 5;
const HEIGHT = STEM_TOP + STEM + 10;
/** Фон тривалості й підкладка ладу — смуга такої висоти посередині струни. */
const SOUND_H = 12;

type Props = {
  /** Номер такту в пісні: «3», неповний — «3.4». */
  label: string;
  /** Тіків у цьому такті (останній буває коротший) і в повному. */
  ticks: number;
  perBar: number;
  beat: number;
  /** Колонки такту, час — від початку такту. */
  columns: readonly StaffColumn[];
  /** Курсор у цьому такті: час від початку такту, скільки він займає, вибрана струна. */
  cursor: { time: number; span: number; line: number | null } | null;
  /** Знаки повтору такту. */
  repeats?: { start: boolean; end: boolean };
  /** Правка: тап — курсор сюди (час від початку такту, прилиплий до колонки чи межі `dur`) і на струну під пальцем. */
  onPick?: (time: number, line: number) => void;
  /** Червона лінія старту — тік такту; `null` — вона не тут. */
  start: number | null;
  /** Дотик до лінійки (у читанні — будь-де): тік під пальцем. */
  onStart: (time: number) => void;
  /** Вибрана тривалість — межі тапу (`snapTime`), лише в правці. */
  dur: number;
  /** Такт виділений (`SONG-147`). */
  selected?: boolean;
  /** Довгий тап — виділити такт чи зняти; поки є виділені (`selecting`), і звичайний тап. */
  onSelect?: () => void;
  selecting?: boolean;
};

export const TabStaff = memo(function TabStaff({ label, ticks, perBar, beat, columns, cursor, repeats, onPick, start, onStart, dur, selected, onSelect, selecting }: Props) {
  const { notes, groups } = barRhythm(columns, ticks, beat);
  const press = useLongPress(onSelect);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (press.fired()) return; // довгий тап — це виділення
    if (selecting && onSelect) return onSelect();
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const line = Math.min(5, Math.max(0, Math.round((e.clientY - r.top - TOP) / GAP)));
    const pxPerTick = (r.width - GUT) / ticks;
    const tick = (px - GUT) / pxPerTick;
    if (!onPick || e.clientY < r.top + RULER) return onStart(Math.max(0, tick));
    // Лад стоїть посередині своєї клітинки: тап у межах пальця від нього — його колонка.
    const off = (c: StaffColumn) => Math.abs(tick - (c.time + GRID_STEP / 2)) * pxPerTick;
    const hit = columns.reduce<StaffColumn | null>((best, c) => (off(c) <= HIT_PX && (!best || off(c) < off(best)) ? c : best), null);
    if (hit) return onPick(hit.time, line);
    onPick(snapTime(tick, dur, ticks), line);
  };
  /** Звучить на екрані: від колонки до наступної чи кінця такту. */
  const shownOf = (i: number) => notes[i]?.shown ?? 0;

  const beamY = (k: number) => STEM_TOP + STEM - 3 - (k - 1) * 5;

  return (
    <div
      className="relative select-none [-webkit-touch-callout:none]"
      style={{ height: HEIGHT, width: barWidth(ticks, perBar), cursor: "pointer" }}
      onClick={onClick}
      {...press.handlers}
    >
      <BarGrid ticks={ticks} beat={beat} top={TOP} height={5 * GAP} />
      {cursor && (
        <div
          data-staff-cursor=""
          aria-hidden
          className="absolute rounded-[2px]"
          style={{ left: x(cursor.time, ticks), width: w(cursor.span, ticks), minWidth: 12, top: 0, bottom: 2, background: CURSOR, scrollMarginTop: 110, scrollMarginBottom: 12 }}
        />
      )}
      {cursor && cursor.line !== null && (
        <div
          aria-hidden
          className="absolute rounded-[2px]"
          style={{ left: x(cursor.time, ticks), width: w(cursor.span, ticks), minWidth: 12, top: TOP + (cursor.line - 0.5) * GAP, height: GAP, background: PICK }}
        />
      )}
      <BeatRuler ticks={ticks} beat={beat} top={TOP} />
      <span className={cn("absolute text-[10px] leading-none", selected ? "font-bold text-blue-600" : "text-slate-400")} style={{ left: GUT + 3, top: 1 }}>
        {label}
      </span>
      {TAB_STRINGS.map((name, s) => (
        <div key={name + s}>
          <span className="absolute w-3 text-center font-mono text-[9px] leading-none text-stone-500" style={{ left: 2, top: TOP + s * GAP - 4 }}>
            {name}
          </span>
          <div className="absolute right-0 h-px bg-stone-400/70" style={{ left: GUT, top: TOP + s * GAP }} />
        </div>
      ))}
      <div className="absolute w-px bg-stone-500" style={{ left: GUT, top: TOP, height: 5 * GAP + 1 }} />
      <div className="absolute right-0 w-px bg-stone-500" style={{ top: TOP, height: 5 * GAP + 1 }} />
      {repeats?.start && <RepeatSign side="start" top={TOP} height={5 * GAP + 1} dots={REPEAT_DOTS} />}
      {repeats?.end && <RepeatSign side="end" top={TOP} height={5 * GAP + 1} dots={REPEAT_DOTS} />}
      {columns.flatMap((c, i) =>
        c.notes.map((n) => {
          const inCursor = !!cursor && cursor.time === c.time;
          const later = columns.slice(i + 1);
          const next = later.find((o) => o.notes.some((m) => m.line === n.line))?.time ?? c.time + shownOf(i);
          // Звучить свою тривалість (без неї — до наступної колонки), але не далі за наступну ноту на цій струні, паузу й кінець такту.
          const stop = later.find((o) => o.rest || o.notes.some((m) => m.line === n.line))?.time ?? ticks;
          const end = Math.min(c.time + (n.length ?? c.length ?? shownOf(i)), stop, ticks);
          const base = inCursor ? (cursor.line === n.line ? PICK : CURSOR) : inShade(c.time, beat) ? SHADE : PAPER;
          return (
            <span key={n.key}>
              <span aria-hidden data-staff-sound="" className="absolute rounded-[2px]" style={{ left: x(c.time, ticks), width: w(Math.max(end - c.time, GRID_STEP), ticks), top: TOP + n.line * GAP - SOUND_H / 2, height: SOUND_H, background: SOUND }} />
              {n.effects && <NoteEffects effects={n.effects} string={n.line} left={mid(c.time, ticks)} slide={w(next - c.time, ticks)} />}
              {/* Підкладка ладу ховає струну під ним — того ж кольору, що фон тривалості на тому, що під ладом. */}
              {/* Одна цифра — посередині клітинки; дві ширші за неї — від її лівого краю, зайве йде у фон цієї ж ноти. */}
              <span
                className={cn(
                  "absolute flex -translate-y-1/2 items-center font-mono font-medium tabular-nums",
                  n.value.length > 1 ? "text-[11px] tracking-[-0.06em]" : "-translate-x-1/2 px-px text-[13px]",
                )}
                style={{ left: n.value.length > 1 ? x(c.time, ticks) : mid(c.time, ticks), top: TOP + n.line * GAP, height: SOUND_H, color: INK, background: `linear-gradient(${SOUND}, ${SOUND}), ${base}` }}
              >
                {n.value}
              </span>
            </span>
          );
        }),
      )}
      {palmMutes(columns, shownOf).map(({ from, to }) => (
        <div key={`pm${from}`} aria-hidden className="absolute flex items-center gap-0.5" style={{ left: mid(from, ticks, -7), width: `calc(${w(to - from, ticks)} + 7px)`, top: TOP - 13, height: 10 }}>
          <span className="text-[8px] font-semibold leading-none text-stone-700">P.M.</span>
          <span className="flex-1 border-t border-dashed border-stone-500" />
        </div>
      ))}
      {notes.map(
        (n) =>
          n.rest && (
            <div key={`r${n.time}`} aria-hidden data-staff-rest="" className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: mid(n.time, ticks), top: TOP + 2.5 * GAP }}>
              <RestGlyph base={n.base} dotted={n.dotted} />
            </div>
          ),
      )}
      {notes.map((n) =>
        n.base >= 384 || n.rest ? null : (
          <div key={`s${n.time}`}>
            <div className="absolute" style={{ ...stem, left: mid(n.time, ticks), top: STEM_TOP, height: n.base >= 192 ? STEM / 2 : STEM }} />
            {n.dotted && <div className="absolute size-[3px] rounded-full" style={{ left: mid(n.time, ticks, 4), top: STEM_TOP + STEM - 4, background: INK }} />}
          </div>
        ),
      )}
      <Beams notes={notes} groups={groups} ticks={ticks} beamY={beamY} />
      {tupletMarks(notes, groups).map(({ from, to, n }) => (
        <span
          key={`t${from}`}
          className="absolute -translate-x-1/2 text-[9px] italic leading-none text-stone-600"
          style={{ left: `calc(${mid(from, ticks)} / 2 + ${mid(to, ticks)} / 2)`, top: STEM_TOP + STEM + 1 }}
        >
          {n}
        </span>
      ))}
      {start !== null && <StartLine at={start} ticks={ticks} height={TOP - 4 + 5 * GAP} />}
      <div data-needle="" aria-hidden className="absolute hidden w-[2px] -translate-x-1/2 rounded-full bg-red-500" style={{ left: NEEDLE_LEFT, top: TOP - 8, height: 5 * GAP + 16 }} />
      {/* Виділення — накладкою поверх, з множенням (тонує й підкладки ладів), від краю до краю екрана. */}
      {selected && <div aria-hidden data-staff-selected="" className="pointer-events-none absolute inset-0 mix-blend-multiply" style={SELECTED_BLEED} />}
    </div>
  );
});

const stem = { width: 1.25, background: INK };
/** Крапки знака повтору — між струнами G і D. */
const REPEAT_DOTS = [TOP + 1.5 * GAP, TOP + 3.5 * GAP];

/** Поспіль колонки з P.M. на будь-якій ноті — одна позначка «P.M. - - -» над ними. */
function palmMutes(columns: readonly StaffColumn[], shownOf: (i: number) => number) {
  const out: { from: number; to: number }[] = [];
  columns.forEach((c, i) => {
    if (!c.notes.some((n) => n.effects?.includes("pm"))) return;
    const last = out[out.length - 1];
    const prev = columns[i - 1];
    if (last && prev && last.to === prev.time + shownOf(i - 1) && prev.notes.some((n) => n.effects?.includes("pm"))) last.to = c.time + shownOf(i);
    else out.push({ from: c.time, to: c.time + shownOf(i) });
  });
  return out;
}

/** Хвиля вібрато — повторюваний візерунок. */
const WAVE = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='8' height='5'><path d='M0 2.5 Q2 0 4 2.5 T8 2.5' fill='none' stroke='${INK}' stroke-width='1.2'/></svg>`)}")`;

/**
 * Прийоми ноти: бенд — стрілка вгору над стан з «full», реліз — стрілка вниз,
 * вібрато — хвиля над станом, слайд — коса риска до наступної ноти на цій
 * струні (`slide` — ширина до неї). `left` — центр знака ноти.
 */
function NoteEffects({ effects, string, left, slide }: { effects: readonly TabEffect[]; string: number; left: string; slide: string }) {
  const has = (e: TabEffect) => effects.includes(e);
  const y = TOP + string * GAP;
  const h = y - (TOP - 9);
  const bend = has("bend");
  const release = has("release");
  const up = has("slide-up");
  return (
    <>
      {(bend || release) && (
        <svg aria-hidden className="absolute overflow-visible" style={{ left: `calc(${left} + 6px)`, top: TOP - 9, width: 18, height: h }} fill="none" stroke={INK} strokeWidth="1.2">
          {bend && <path d={`M0 ${h - 2} Q7 ${h - 2} 7 2`} />}
          {bend && <polygon points="4.5,5 7,0 9.5,5" fill={INK} stroke="none" />}
          {release && <path d={bend ? `M7 2 Q14 2 14 ${h - 3}` : `M0 2 Q7 2 7 ${h - 3}`} />}
          {release && <polygon points={bend ? `11.5,${h - 5} 14,${h} 16.5,${h - 5}` : `4.5,${h - 5} 7,${h} 9.5,${h - 5}`} fill={INK} stroke="none" />}
        </svg>
      )}
      {bend && (
        <span aria-hidden className="absolute text-[7px] font-semibold leading-none text-stone-700" style={{ left: `calc(${left} + 15px)`, top: TOP - 13 }}>
          full
        </span>
      )}
      {has("vibrato") && <div aria-hidden className="absolute" style={{ left: `calc(${left} - 4px)`, width: `max(${slide}, 16px)`, top: TOP - 8, height: 5, backgroundImage: WAVE, backgroundRepeat: "repeat-x" }} />}
      {(up || has("slide-down")) && (
        <svg aria-hidden className="absolute" preserveAspectRatio="none" viewBox="0 0 10 8" style={{ left: `calc(${left} + 7px)`, width: `max(calc(${slide} - 14px), 6px)`, top: y - 4, height: 8 }}>
          <line x1="0" y1={up ? 8 : 0} x2="10" y2={up ? 0 : 8} stroke={INK} strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </>
  );
}
