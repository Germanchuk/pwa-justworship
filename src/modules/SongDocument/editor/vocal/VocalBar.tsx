/**
 * Такт вокалу (`SONG-180`): склади на висоті своїх нот, угорі — акорди такту.
 *
 *   3  Am          F                ← акорди там, де звучать
 *   A ┈┈┈┈┈▐свя▌┈┈┈┈┈┈┈┈┈┈┈┈        ← вище нота — вище склад; лінія — тоніка пісні
 *     ▐Ти▌      ▐тий▔▔▔▔▌           ← ширина — скільки тягнеться
 *                       ▐Гос▌▐подь▌ ← сірі внизу — ще без ноти
 *
 * Такти перемальовуються лише змінені: усе, що такт показує, — у `view`, а
 * порівнює `memo` його відбиток (`viewKey`). Геометрія — CSS (`calc` від частки
 * такту), JS лише переводить тап у склад. Мишею склади ще й тягнуть — `useNoteDrag`.
 */
import { memo, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { BarFrame, BarGrid } from "../staff/parts";
import { barWidth, CURSOR, GUT, INK, w, x } from "../staff/shared";
import { sameProps } from "../strip/sameProps";
import type { BarSyllable, BarView } from "./bars";
import { BLOCK, fieldOf, noteName, topOf } from "./pitch";

/** Ряд акордів угорі, сірий ряд складів без нот. */
const CHORDS = 20;
const REST = 22;
/** Такт без складів (програш) — лише акорди: місце на телефоні — тактам, де співають. */
const SILENT = 14;
/** Ширина цифри чи літери складу відносно кегля — щоб вузький склад став дрібнішим, а не наліз на сусіда. */
const LETTER = 0.58;
/** Такт на найвужчому телефоні, px. */
const NARROW_BAR = 330;

type Props = {
  view: BarView;
  viewKey: string;
  perBar: number;
  beat: number;
  /** Вікно висот, спільне для всіх тактів. */
  lo: number;
  hi: number;
  /** Тоніка пісні (0 — до); немає — лінії немає. */
  tonic: number | null;
  flats: boolean;
  /** Правка: тап вибирає найближчий склад. */
  onPick?: (key: string) => void;
};

export const VocalBar = memo(function VocalBar({ view, perBar, beat, lo, hi, tonic, flats, onPick }: Props) {
  const { ticks, syllables } = view;
  const sung = syllables.length > 0;
  const height = CHORDS + (sung ? fieldOf({ lo, hi }) + REST : SILENT);
  const top = (midi: number | null) => CHORDS + topOf(midi, { lo, hi });
  const picked = syllables.filter((s) => s.picked);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!onPick || !syllables.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const time = ((e.clientX - r.left - GUT) / (r.width - GUT)) * ticks;
    const away = (s: BarSyllable) => Math.max(s.from - time, time - s.to, 0);
    onPick(syllables.reduce((best, s) => (away(s) < away(best) ? s : best)).key);
  };

  return (
    <>
      {view.section && <h3 className="truncate pt-3 pb-1 pl-[18px] text-sm font-bold text-[#1e3a8a]">{view.section}</h3>}
      <BarFrame parts={view.parts} ticks={ticks}>
        <div
          className="relative mb-1.5 select-none [-webkit-touch-callout:none]"
          style={{ height, width: barWidth(ticks, perBar), cursor: onPick ? "pointer" : undefined }}
          onClick={onClick}
        >
          <BarGrid ticks={ticks} beat={beat} top={CHORDS} height={height - CHORDS} step={24} bleed={0} />
          {picked.map((s) => (
            <div
              key={s.key}
              data-staff-cursor=""
              aria-hidden
              className="absolute inset-y-0 rounded-[3px] opacity-35"
              style={{ left: x(s.from, ticks), width: w(s.to - s.from, ticks), background: CURSOR, scrollMarginBlock: `12px ${height + 20}px` }}
            />
          ))}
          <span className="absolute left-0 text-[10px] leading-none text-slate-400" style={{ top: 6 }}>
            {view.label}
          </span>
          {view.chords.map((c) => (
            <span key={c.from} className="absolute truncate text-sm leading-none font-semibold text-stone-600" style={{ left: x(c.from, ticks, 2), top: 3 }}>
              {c.name}
            </span>
          ))}
          {sung &&
            tonic !== null &&
            octavesOf(tonic, lo, hi).map((midi) => (
              <div key={midi} aria-hidden className="pointer-events-none absolute right-0 left-0" style={{ top: top(midi) + BLOCK / 2 }}>
                <span className="absolute left-0 -translate-y-1/2 text-[9px] leading-none font-semibold text-stone-400">{noteName(midi, flats)}</span>
                <div className="absolute right-0 border-t border-dashed border-stone-400/60" style={{ left: GUT }} />
              </div>
            ))}
          <div className="absolute w-px bg-stone-500" style={{ left: GUT, top: CHORDS, bottom: 0 }} />
          <div className="absolute right-0 w-px bg-stone-500" style={{ top: CHORDS, bottom: 0 }} />
          {syllables.map((s) => {
            const [text, noted] = [s.extra ? "–" : s.text, s.midi !== null];
            const size = Math.min(14, Math.max(9, ((s.to - s.from) / perBar) * (NARROW_BAR / LETTER / Math.max(1, text.length))));
            return (
              <div
                key={s.key}
                data-syllable={s.key}
                className={cn(
                  "absolute flex items-center whitespace-nowrap",
                  s.starts && "rounded-l-[4px]",
                  noted ? "bg-[#c9d4f3]" : "bg-stone-300/60 text-stone-500",
                  onPick && "cursor-grab",
                )}
                style={{
                  left: x(s.from, ticks, 1),
                  width: `calc(${w(s.to - s.from, ticks)} - 1px)`,
                  top: top(s.midi),
                  height: BLOCK,
                  ...(noted && { color: INK, borderLeft: s.starts ? "2px solid #1e3a8a" : undefined }),
                  ...(s.picked && { background: CURSOR, color: INK }),
                }}
              >
                {s.starts && (
                  <span className="pl-px leading-none font-semibold" style={{ fontSize: size }}>
                    {text}
                  </span>
                )}
                {s.starts && noted && <span className="absolute bottom-full left-0 text-[9px] leading-[10px] text-stone-500">{noteName(s.midi!, flats)}</span>}
                {onPick && s.ends && <span data-edge="" aria-hidden className="absolute inset-y-0 right-0 w-[min(8px,40%)] cursor-ew-resize hover:bg-black/20" />}
              </div>
            );
          })}
          {/* Голка — `left` їй ставить програвач (`StaffPlay`). */}
          <div data-needle="" aria-hidden className="absolute hidden w-[2px] -translate-x-1/2 rounded-full bg-red-500" style={{ top: CHORDS - 4, bottom: 0 }} />
        </div>
      </BarFrame>
    </>
  );
}, sameProps<Props>("view"));

/** Тоніка в кожній октаві вікна. */
function octavesOf(tonic: number, lo: number, hi: number) {
  const out: number[] = [];
  for (let midi = lo; midi <= hi; midi++) if (midi % 12 === tonic) out.push(midi);
  return out;
}
