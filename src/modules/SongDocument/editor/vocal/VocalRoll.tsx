/**
 * Піаніно-рол вокалу (`SONG-180`): усі такти пісні одним рядом, зліва — піаніно,
 * що не гортається. Рядок — півтон; разом рядки займають усю висоту вигляду.
 *
 *   ┌────┬ Куплет ─────────────────┬ Приспів ───
 *   │ ⇔  │1            │2          │3              ← назва частини пливе, поки триває;
 *   │    │Am     F     │C          │                 у правці дотик до неї виділяє частину
 *   │ A ▌│      ▐свя▌  │           │
 *   │ G ▌│▐Ти▌         │           │
 *   │ F ▌│         ▐тий│▔▔▔▌       │
 *   │ 🥁 │             │     ▐Гос▌ │               ← рядок ритму: склади без ноти (`SONG-201`)
 *   └────┴─────────────┴───────────┴────
 */
import { useLayoutEffect, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Copy, Drum, UnfoldHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useVoiceNow } from "../../playback/voiceNow";
import { PAPER } from "../staff/shared";
import type { VocalBarData } from "./bars";
import { isBlackKey, noteColor, noteName, type PitchWindow } from "./pitch";
import { HEAD_PX, KEYS_PX, NUMBER_PX, RHYTHM_PX, rollStyle, SECTION_PX, STEP_SIZES, stepSize } from "./roll";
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
  /** Чи видно рядок ритму. */
  rhythm: boolean;
  /** Червона лінія старту: такт і тік у ньому (`PLAY-72`). */
  start: { i: number; time: number } | null;
  onPick?: (key: string, extend: boolean) => void;
  /** Виділити частину пісні (`partsOf`); виділена вже вся — зняти. */
  onPart?: (part: number) => void;
  onStart: (index: number, time: number) => void;
  onChord: (name: string) => void;
  /** Клавіша піаніно зліва. */
  onKey: (midi: number) => void;
  /** Барабан зліва — стук рядка ритму. */
  onKnock: () => void;
  /** Коробка, що гортається. */
  scroller: RefObject<HTMLElement | null>;
  /** Після останнього такту. */
  children?: ReactNode;
};

export function VocalRoll({ bars, range, beat, grid, tonic, flats, rhythm, start, onPick, onPart, onStart, onChord, onKey, onKnock, scroller, children }: Props) {
  const step = useSyncExternalStore(stepSize.subscribe, stepSize.read);
  // Частина пісні — від такту з її назвою до наступної.
  const sections: { view: VocalBarData["view"]; part: number | null; i: number }[][] = [];
  bars.forEach(({ view, part }, i) => (view.section !== null || !sections.length ? sections.push([{ view, part, i }]) : sections[sections.length - 1].push({ view, part, i })));

  return (
    // На Mac смуга прокрутки лягає поверх низу й забирає натиск: під рядком ритму для неї є місце.
    <div className={cn("flex w-max min-w-full", rhythm && "[@media(pointer:fine)]:pb-4")} style={rollStyle(range, tonic, step, grid)}>
      <SungBlock scroller={scroller} />
      <Keys range={range} tonic={tonic} flats={flats} rhythm={rhythm} onKey={onKey} onKnock={onKnock} scroller={scroller} />
      {/* Свій контекст накладання: без нього Safari дає окремий шар кожному складу, що проїжджає під піаніно. */}
      <div className="isolate flex h-full">
        {sections.map((list) => (
          <div key={keyOf(list[0])} className="relative flex h-full shrink-0">
            {list[0].view.section !== null && (
              <div className="pointer-events-none absolute inset-0 z-[2]">
                <h3 className="sticky w-fit max-w-60 text-xs font-bold text-[#1e3a8a]" style={{ left: KEYS_PX, lineHeight: `${SECTION_PX}px` }}>
                  {onPart && list[0].part !== null ? <PartName name={list[0].view.section} onClick={() => onPart(list[0].part!)} /> : <span className="block truncate px-1">{list[0].view.section}</span>}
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
                rhythm={rhythm}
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

/** Назва частини, що її виділяє (`SONG-215`). Дотику — ще й висота номера такту під нею. */
function PartName({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title="Виділити частину" className="group pointer-events-auto flex max-w-full touch-manipulation items-start" style={{ height: SECTION_PX + NUMBER_PX }}>
      <span className="flex min-w-0 items-center gap-1 rounded-br-md bg-[#dfe3ee] px-1.5 group-active:bg-[#c8d0e4]">
        <span className="truncate">{name}</span>
        <Copy className="size-3 shrink-0 opacity-60" />
      </span>
    </button>
  );
}

/** Піаніно зліва: по клавіші на рядок, край — кольором ноти; угорі — ширина такту, унизу — стук рядка ритму. */
function Keys({ range, tonic, flats, rhythm, onKey, onKnock, scroller }: Pick<Props, "range" | "tonic" | "flats" | "rhythm" | "onKey" | "onKnock" | "scroller">) {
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
      {rhythm && (
        <button type="button" tabIndex={-1} onClick={onKnock} aria-label="Склади без ноти: стук" title="Склади без ноти відстукують" className="flex shrink-0 touch-manipulation items-center justify-center border-t border-stone-400 bg-stone-300 text-stone-600 active:bg-stone-400" style={{ height: RHYTHM_PX }}>
          <Drum className="size-4" />
        </button>
      )}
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
