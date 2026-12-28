/**
 * Такт піаніно-ролу вокалу (`SONG-180`): склади на рядках своїх нот, угорі —
 * акорди такту. Такти стоять у ряд, риска до риски (`VocalRoll`).
 *
 *   │3                          ← номер такту
 *   │Am          F              ← акорди там, де звучать
 *   │                  ▐Гос▌    ← сірі під акордами — ще без ноти
 *   ├───────────────────────
 *   │      ▐свя ▌               ← рядок — півтон, колір — нота (`noteColor`)
 *   │▐Ти  ▌
 *   │            ▐тий       ▌   ← ширина — скільки тягнеться
 *
 * Такти перемальовуються лише змінені: усе, що такт показує, — у `view`, а
 * порівнює `memo` його відбиток (`viewKey`). Місце складу — CSS (`roll.ts`), JS
 * лише переводить тап у склад. Мишею склади ще й тягнуть — `useNoteDrag`.
 */
import { memo, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { BarFrame } from "../staff/parts";
import { CURSOR, INK } from "../staff/shared";
import { sameProps } from "../strip/sameProps";
import type { BarSyllable, BarView } from "./bars";
import { noteColor, noteName } from "./pitch";
import { across, atPitch, gridOf, HEAD_PX, NUMBER_PX, REST_PX, SECTION_PX, widthOf } from "./roll";

/** Ширина літери складу відносно кегля — щоб вузький склад став дрібнішим, а не наліз на сусіда. */
const LETTER = 0.58;
/** Поля обабіч складу, px. */
const PAD_PX = 5;

type Props = {
  view: BarView;
  viewKey: string;
  beat: number;
  flats: boolean;
  /** Правка: тап вибирає найближчий склад. */
  onPick?: (key: string) => void;
};

export const VocalBar = memo(function VocalBar({ view, beat, flats, onPick }: Props) {
  const { ticks, syllables } = view;

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!onPick || !syllables.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const time = ((e.clientX - r.left) / r.width) * ticks;
    const away = (s: BarSyllable) => Math.max(s.from - time, time - s.to, 0);
    onPick(syllables.reduce((best, s) => (away(s) < away(best) ? s : best)).key);
  };
  const blocks = (noted: boolean) =>
    syllables
      .filter((s) => (s.midi !== null) === noted)
      .map((s) => <Block key={s.key} s={s} ticks={ticks} flats={flats} grab={!!onPick} />);

  return (
    <BarFrame parts={view.parts} ticks={ticks} width={widthOf(ticks)}>
      <div className={cn("flex h-full flex-col select-none before:absolute before:inset-y-0 before:left-0 before:z-[1] before:w-px before:bg-stone-500 [-webkit-touch-callout:none]", onPick && "cursor-pointer")} onClick={onClick}>
        <div className="relative shrink-0" style={{ height: HEAD_PX }}>
          <span className="absolute left-1 text-[10px] leading-none text-slate-400" style={{ top: SECTION_PX }}>
            {view.label}
          </span>
          {view.chords.map((c) => (
            <span key={c.from} className="absolute truncate pl-1 text-sm leading-none font-semibold text-stone-600" style={{ ...across(c.from, ticks, ticks), top: SECTION_PX + NUMBER_PX + 1 }}>
              {c.name}
            </span>
          ))}
        </div>
        <div className="relative shrink-0 border-b border-stone-400" style={{ height: REST_PX }}>
          {blocks(false)}
        </div>
        <div data-pitch-field="" className="relative min-h-0 flex-1 overflow-y-clip" style={{ background: gridOf(beat) }}>
          {syllables.map((s) => s.picked && <div key={s.key} aria-hidden className="absolute inset-y-0 opacity-30" style={{ ...across(s.from, s.to, ticks), background: CURSOR }} />)}
          {blocks(true)}
          {/* Голка — частку такту `--at` їй дає програвач (`showNeedle`). */}
          <div data-needle="" aria-hidden className="absolute inset-y-0 z-[1] hidden w-[2px] -translate-x-1/2 rounded-full bg-red-500" style={{ left: "calc(100% * var(--at, 0))" }} />
        </div>
      </div>
    </BarFrame>
  );
}, sameProps<Props>("view"));

type BlockProps = { s: BarSyllable; ticks: number; flats: boolean; grab: boolean };

/**
 * Склад: з нотою — на її рядку, її кольором, без ноти — сірий під акордами.
 * Крізь риску такту склад — один: кожна його частина показує свій шматок
 * спільного тексту (`past`), тож слово йде через риску не розірваним.
 */
function Block({ s, ticks, flats, grab }: BlockProps) {
  const text = s.extra ? "–" : s.text;
  const noted = s.midi !== null;
  const starts = !s.past;
  return (
    <div
      data-syllable={s.key}
      data-staff-cursor={s.picked ? "" : undefined}
      // Назва ноти, якій поруч із текстом тісно, переходить на другий рядок, а його обрізано; сам текст за край складу виходити може.
      className={cn(
        "absolute flex flex-wrap content-start leading-none whitespace-nowrap",
        starts && "rounded-l-[4px]",
        s.ends ? "rounded-r-[4px] [clip-path:inset(0_-100vmax_0_0)]" : "[clip-path:inset(0)]",
        grab && "cursor-grab",
        "data-[sung]:brightness-90 data-[sung]:saturate-200",
      )}
      style={{
        ...across(s.from, s.to, ticks),
        ...(noted ? atPitch(s.midi!) : { top: 1, bottom: 5 }),
        color: noted || s.picked ? INK : "#78716c",
        background: noted ? noteColor(s.midi!) : s.picked ? CURSOR : "#d6d3d1",
        boxShadow: s.picked ? `inset 0 0 0 2px ${INK}` : `inset ${starts ? 2 : 0}px 0 0 rgb(0 0 0 / 0.35), inset 0 0 0 1px rgb(0 0 0 / 0.12)`,
        scrollMarginInline: 96,
      }}
    >
      <span
        className="flex h-full items-center pl-[4px] font-semibold"
        style={{ marginLeft: `calc(-1 * ${widthOf(s.past)})`, fontSize: `clamp(9px, (${widthOf(s.whole)} - ${PAD_PX}px) / ${LETTER * Math.max(1, text.length)}, 14px)` }}
      >
        {text}
      </span>
      {s.ends && noted && <span className="ml-auto flex h-full items-center px-1 text-[9px] text-black/55">{noteName(s.midi!, flats)}</span>}
      {grab && s.ends && <span data-edge="" aria-hidden className="absolute inset-y-0 right-0 w-[min(8px,40%)] cursor-ew-resize hover:bg-black/20" />}
    </div>
  );
}
