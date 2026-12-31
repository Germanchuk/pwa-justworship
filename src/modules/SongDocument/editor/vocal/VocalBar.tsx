/**
 * Такт піаніно-ролу вокалу (`SONG-180`): склади на рядках своїх нот, угорі —
 * акорди такту. Такти стоять у ряд, риска до риски (`VocalRoll`).
 *
 *   │3     ▼                    ← номер такту
 *   │Am    ┃     F              ← акорди там, де звучать; дотик — почути
 *   ├──────┃────────────────
 *   │      ▐свя ▌               ← рядок — півтон, колір — нота (`noteColor`)
 *   │▐Ти  ▌┃                    ← ширина — скільки тягнеться
 *   │  ░░░░┃░░░                 ← блідо — інші голоси (`SONG-214`)
 *   ├──────┃────────────────
 *   │      ┃     ▐Гос▌  ┆на  ┆   ← рядок ритму: ноти ще не вибрали — сірий; пунктир — голос тут мовчить
 *          ┃ червона лінія, звідки грає ▶; ставить її дотик повз склади
 *
 * Такти перемальовуються лише змінені: усе, що такт показує, — у `view`, а
 * порівнює `memo` його відбиток (`viewKey`). Місце складу — CSS (`roll.ts`), JS
 * лише переводить тап у склад чи мить. Мишею склади ще й тягнуть — `useNoteDrag`.
 */
import { memo, type CSSProperties, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { BarFrame } from "../staff/parts";
import { CURSOR, INK, SELECTED } from "../staff/shared";
import { sameProps } from "../strip/sameProps";
import { pieceKey, type BarSyllable, type BarView } from "./bars";
import { noteColor, noteName } from "./pitch";
import { across, atPitch, gridOf, HEAD_PX, IN_RHYTHM, NUMBER_PX, RHYTHM_PX, SECTION_PX, widthOf } from "./roll";

/** Ширина літери складу відносно кегля — щоб вузький склад став дрібнішим, а не наліз на сусіда. */
const LETTER = 0.58;
/** Тло рядка ритму. */
const RHYTHM_BG = "linear-gradient(rgba(120, 113, 108, 0.1) 0 0)";
/** Поля обабіч складу, px. */
const PAD_PX = 5;

type Props = {
  view: BarView;
  viewKey: string;
  /** Котрий це такт пісні. */
  index: number;
  beat: number;
  flats: boolean;
  /** Чи видно рядок ритму. */
  rhythm: boolean;
  /** Червона лінія старту — тік такту; `null` — вона не тут. */
  start: number | null;
  /** Правка: дотик до складу вибирає його; з Shift — виділяє до нього. */
  onPick?: (key: string, extend: boolean) => void;
  /** Дотик повз склади (у читанні — будь-де): такт і тік у ньому. */
  onStart: (index: number, time: number) => void;
  /** Дотик до акорду. */
  onChord: (name: string) => void;
};

export const VocalBar = memo(function VocalBar({ view, index, beat, flats, rhythm, start, onPick, onStart, onChord }: Props) {
  const { ticks, syllables } = view;

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const key = (e.target as HTMLElement).closest<HTMLElement>("[data-syllable]")?.dataset.syllable;
    if (key && onPick) return onPick(key, e.shiftKey);
    const r = e.currentTarget.getBoundingClientRect();
    onStart(index, ((e.clientX - r.left) / r.width) * ticks);
  };
  /** Під складами — вибраний склад і виділене: смугою на всю висоту поля нот і рядка ритму. */
  const marks = (
    <>
      {view.zone && <div data-zone="" aria-hidden className="absolute inset-y-0" style={{ ...across(view.zone.from, view.zone.to, ticks), background: SELECTED }} />}
      {syllables.map((s) => s.picked && <div key={pieceKey(s)} aria-hidden className="absolute inset-y-0 opacity-30" style={{ ...across(s.from, s.to, ticks), background: CURSOR }} />)}
    </>
  );
  const block = (s: BarSyllable) => <Block key={pieceKey(s)} s={s} ticks={ticks} flats={flats} grab={!!onPick} />;

  return (
    <BarFrame parts={view.parts} ticks={ticks} width={widthOf(ticks)}>
      <div className="flex h-full flex-col select-none before:absolute before:inset-y-0 before:left-0 before:z-[1] before:w-px before:bg-stone-500 [-webkit-touch-callout:none]">
        <div className="relative shrink-0 border-b border-stone-400" style={{ height: HEAD_PX }}>
          <span className="absolute left-1 text-[10px] leading-none text-slate-400" style={{ top: SECTION_PX }}>
            {view.label}
          </span>
          {view.chords.map((c) => (
            // Дотику — уся висота під назвою частини й уся ширина до наступного акорду: він лежить поверх.
            <button
              key={c.from}
              type="button"
              tabIndex={-1}
              onClick={() => onChord(c.name)}
              aria-label={`Зіграти ${c.name}`}
              className="absolute bottom-0 cursor-pointer touch-manipulation truncate pl-1 text-left text-sm leading-none font-semibold text-stone-600 active:bg-black/10"
              style={{ ...across(c.from, ticks, ticks), top: SECTION_PX, paddingTop: NUMBER_PX }}
            >
              {c.name}
            </button>
          ))}
        </div>
        <div className="relative flex min-h-0 flex-1 cursor-pointer touch-manipulation flex-col" onClick={onClick}>
          <div data-pitch-field="" className="relative min-h-0 flex-1 overflow-y-clip" style={{ background: gridOf(beat) }}>
            {view.others.map((n, i) => (
              <div key={i} data-other-voice="" aria-hidden className="pointer-events-none absolute rounded-[3px] opacity-35" style={{ ...across(n.from, n.to, ticks), ...atPitch(n.midi), background: noteColor(n.midi) }} />
            ))}
            {marks}
            {syllables.filter((s) => s.midi !== null).map(block)}
          </div>
          {rhythm && (
            <div data-rhythm="" className="relative shrink-0 border-t border-stone-400" style={{ height: RHYTHM_PX, background: gridOf(beat, RHYTHM_BG) }}>
              {marks}
              {syllables.filter((s) => s.midi === null).map(block)}
            </div>
          )}
          {/* Голка — частку такту `--at` їй дає програвач (`showNeedle`). */}
          <div data-needle="" aria-hidden className="pointer-events-none absolute inset-y-0 z-[1] hidden w-[2px] -translate-x-1/2 rounded-full bg-red-500" style={{ left: "calc(100% * var(--at, 0))" }} />
        </div>
      </div>
      {start !== null && (
        // Прапорець угорі відрізняє лінію старту від голки, що йде сіткою.
        <div data-start-line="" aria-hidden className="pointer-events-none absolute inset-y-0 z-[2] w-[2px] -translate-x-1/2 bg-red-600" style={{ left: `${(start / ticks) * 100}%` }}>
          <div className="absolute top-0 left-1/2 -translate-x-1/2 border-x-[6px] border-t-[9px] border-x-transparent border-t-red-600" />
        </div>
      )}
    </BarFrame>
  );
}, sameProps<Props>("view"));

type BlockProps = { s: BarSyllable; ticks: number; flats: boolean; grab: boolean };

/**
 * Склад: з нотою — на її висоті, її кольором, без ноти — сірий, у рядку ритму,
 * а голос на ньому мовчить (`SONG-212`) — там само, порожній, пунктиром.
 * Крізь риску такту склад — один: кожна його частина показує свій шматок
 * спільного тексту (`past`), тож слово йде через риску не розірваним.
 */
function Block({ s, ticks, flats, grab }: BlockProps) {
  const text = s.extra ? "–" : s.text;
  const starts = !s.past;
  const place: CSSProperties = s.midi === null ? IN_RHYTHM : atPitch(s.midi);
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
        s.silent && "border border-dashed border-stone-400",
      )}
      style={{
        ...across(s.from, s.to, ticks),
        ...place,
        color: s.silent ? "#a8a29e" : INK,
        background: s.silent ? "transparent" : noteColor(s.midi),
        boxShadow: s.picked ? `inset 0 0 0 2px ${INK}` : s.silent ? undefined : `inset ${starts ? 2 : 0}px 0 0 rgb(0 0 0 / 0.35), inset 0 0 0 1px rgb(0 0 0 / 0.12)`,
        scrollMarginInline: 96,
      }}
    >
      <span
        className="flex h-full items-center pl-[4px] font-semibold"
        style={{ marginLeft: `calc(-1 * ${widthOf(s.past)})`, fontSize: `clamp(9px, (${widthOf(s.whole)} - ${PAD_PX}px) / ${LETTER * Math.max(1, text.length)}, 14px)` }}
      >
        {text}
      </span>
      {s.ends && s.midi !== null && <span className="ml-auto flex h-full items-center px-1 text-[9px] text-black/55">{noteName(s.midi, flats)}</span>}
      {grab && s.ends && <span data-edge="" aria-hidden className="absolute inset-y-0 right-0 w-[min(8px,40%)] cursor-ew-resize hover:bg-black/20" />}
    </div>
  );
}
