/**
 * Піаніно-рол вокалу (`SONG-180`): усі такти пісні одним рядом, зліва — піаніно,
 * що не гортається. Рядок — півтон; разом рядки займають усю висоту вигляду.
 *
 *   ┌────┬ Куплет ─────────────────┬ Приспів ───
 *   │ ⇔  │1            │2          │3              ← назва частини пливе, поки триває
 *   │    │Am     F     │C          │
 *   │ A ▌│      ▐свя▌  │           │
 *   │ G ▌│▐Ти▌         │           │▐Гос▌
 *   │ F ▌│         ▐тий│▔▔▔▌       │
 *   └────┴─────────────┴───────────┴────
 */
import { useLayoutEffect, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { UnfoldHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useVoiceNow } from "../../playback/voiceNow";
import { PAPER } from "../staff/shared";
import type { VocalBarData } from "./bars";
import { isBlackKey, noteColor, noteName, type PitchWindow } from "./pitch";
import { HEAD_PX, KEYS_PX, rollStyle, SECTION_PX, STEP_SIZES, stepSize } from "./roll";
import { VocalBar } from "./VocalBar";

type Props = {
  bars: readonly VocalBarData[];
  range: PitchWindow;
  beat: number;
  /** Вибраний крок — клітинка сітки. */
  grid: number;
  /** Тоніка пісні (`tonicNote`). */
  tonic: number;
  flats: boolean;
  /** Червона лінія старту: такт і тік у ньому (`PLAY-72`). */
  start: { i: number; time: number } | null;
  onPick?: (key: string) => void;
  onStart: (index: number, time: number) => void;
  onChord: (name: string) => void;
  /** Клавіша піаніно зліва. */
  onKey: (midi: number) => void;
  /** Коробка, що гортається. */
  scroller: RefObject<HTMLElement | null>;
  /** Після останнього такту. */
  children?: ReactNode;
};

export function VocalRoll({ bars, range, beat, grid, tonic, flats, start, onPick, onStart, onChord, onKey, scroller, children }: Props) {
  const step = useSyncExternalStore(stepSize.subscribe, stepSize.read);
  // Частина пісні — від такту з її назвою до наступної.
  const sections: { view: VocalBarData["view"]; i: number }[][] = [];
  bars.forEach(({ view }, i) => (view.section !== null || !sections.length ? sections.push([{ view, i }]) : sections[sections.length - 1].push({ view, i })));

  return (
    <div className="flex w-max min-w-full" style={rollStyle(range, tonic, step, grid)}>
      <SungBlock scroller={scroller} />
      <Keys range={range} tonic={tonic} flats={flats} onKey={onKey} scroller={scroller} />
      {/* Свій контекст накладання: без нього Safari дає окремий шар кожному складу, що проїжджає під піаніно. */}
      <div className="isolate flex h-full">
        {sections.map((list) => (
          <div key={keyOf(list[0])} className="relative flex h-full shrink-0">
            {list[0].view.section !== null && (
              <div className="pointer-events-none absolute inset-0 z-[2]">
                <h3 className="sticky w-fit max-w-60 truncate px-1 text-xs font-bold text-[#1e3a8a]" style={{ left: KEYS_PX, lineHeight: `${SECTION_PX}px` }}>
                  {list[0].view.section}
                </h3>
              </div>
            )}
            {list.map(({ view, i }) => (
              <VocalBar
                key={keyOf({ view })}
                view={view}
                viewKey={JSON.stringify(view)}
                index={i}
                beat={beat}
                flats={flats}
                start={start?.i === i ? start.time : null}
                onPick={onPick}
                onStart={onStart}
                onChord={onChord}
              />
            ))}
          </div>
        ))}
        <div className="border-l border-stone-500">{children}</div>
      </div>
    </div>
  );
}

const keyOf = ({ view }: Pick<VocalBarData, "view">) => `${view.parts[0].ln}:${view.parts[0].at}`;

/** Піаніно зліва: по клавіші на рядок, край — кольором ноти; угорі — ширина такту. */
function Keys({ range, tonic, flats, onKey, scroller }: Pick<Props, "range" | "tonic" | "flats" | "onKey" | "scroller">) {
  const keys = Array.from({ length: range.hi - range.lo + 1 }, (_, i) => range.hi - i);
  /** Наступна ширина; ліворуч лишається той самий час (прокрутку читаємо до зміни: вужчий рол її обрізає). */
  const widen = () => {
    const [box, was] = [scroller.current!, stepSize.read()];
    const left = box.scrollLeft;
    const next = STEP_SIZES[(STEP_SIZES.findIndex((px) => px === was) + 1) % STEP_SIZES.length];
    flushSync(() => stepSize.write(next));
    box.scrollLeft = (left * next) / was;
  };
  return (
    <div className="sticky left-0 z-[3] flex shrink-0 flex-col border-r border-stone-500" style={{ width: KEYS_PX, background: PAPER }}>
      <button type="button" onClick={widen} aria-label="Ширина тактів" title="Ширина тактів" className="flex shrink-0 items-center justify-center border-b border-stone-400 text-stone-600 active:bg-black/10" style={{ height: HEAD_PX }}>
        <UnfoldHorizontal className="size-5" />
      </button>
      <div className="flex min-h-0 flex-1 flex-col" role="group" aria-label="Висоти">
        {keys.map((midi) => {
          const black = isBlackKey(midi);
          return (
            <button
              key={midi}
              type="button"
              tabIndex={-1}
              onClick={() => onKey(midi)}
              aria-label={`${noteName(midi, flats)}${Math.floor(midi / 12) - 1}`}
              className={cn(
                "flex min-h-0 flex-1 touch-manipulation items-center overflow-hidden border-b border-stone-300 pl-1 text-[9px] leading-none",
                black ? "bg-stone-600 text-stone-300 active:bg-stone-500" : "bg-white text-stone-600 active:bg-stone-200",
                midi % 12 === tonic % 12 && "font-bold",
              )}
              style={{ borderRight: `6px solid ${noteColor(midi)}` }}
            >
              {noteName(midi, flats)}
              {midi % 12 === 0 && Math.floor(midi / 12) - 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Склад, що звучить, — яскравіший (`PLAY-70`): атрибутом у DOM, щоб такти не перемальовувались на кожну ноту. */
function SungBlock({ scroller }: Pick<Props, "scroller">) {
  const key = useVoiceNow()?.key;
  useLayoutEffect(() => {
    if (!key) return;
    const blocks = scroller.current?.querySelectorAll(`[data-syllable="${CSS.escape(key)}"]`) ?? [];
    blocks.forEach((b) => b.setAttribute("data-sung", ""));
    return () => blocks.forEach((b) => b.removeAttribute("data-sung"));
  }, [scroller, key]);
  return null;
}
