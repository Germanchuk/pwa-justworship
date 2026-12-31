/**
 * Клавіатура редактора вокалу (`SONG-183`–`SONG-185`, `SONG-191`, `SONG-203`) —
 * лише в правці. Будова й висота — спільні з табами й кахоном (`Keypad`).
 *
 *   Не ┃ бе ┃ са                                        ← вікно слова (`VocalWord`): поділ на склади
 *   [←] [→]  [−] [+]  [1/16]  [розспів] [скинути час]   ← крок: коли й скільки
 *   ┌┬█┬█┬┬█┬█┬█┬┬█┬█┬┐                                 ← піаніно, гортається вбік; у запису — кнопка тапу
 *   ↶  DEL  ←  →                                        ← дії
 *
 * Крок рухають кнопками, а не пальцем по такту: 1/32 на телефоні — 10 px. На ПК
 * його ще й тягнуть мишею (`useNoteDrag`) — тією ж сіткою, що й кнопки.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Minus, MoveLeft, MoveRight, Plus, RotateCcw, Spline, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Keypad } from "../staff/Keypad";
import { ACTION, CURSOR, INK } from "../staff/shared";
import { isBlackKey, KEYS, noteColor, noteName } from "./pitch";

/** Сітки, якими рухається крок. */
const GRIDS: { ticks: number; name: string }[] = [
  { ticks: 96, name: "1/4" },
  { ticks: 48, name: "1/8" },
  { ticks: 24, name: "1/16" },
  { ticks: 12, name: "1/32" },
];

/** Запис ритму: `next` — склад, який стане з наступним тапом (`null` — склади скінчились), `tapped` — чи вже щось настукали. */
type Take = { next: string | null; tapped: boolean; onTap: (stamp: number) => void };

type Props = {
  /** Склад вибрано — крок доступний. */
  picked: boolean;
  /** Пишуть ритм; `null` — ні. */
  take: Take | null;
  /** Нота вибраного складу; `null` — ще немає. */
  midi: number | null;
  /** Біля якої ноти стоїть піаніно: немає своєї — біля попередньої, бо мелодія йде поруч. */
  near: number;
  /** Висоти акорду, що звучить під складом. */
  chord: readonly number[];
  flats: boolean;
  grid: number;
  setGrid: (ticks: number) => void;
  onMove: (dir: 1 | -1) => void;
  onStretch: (dir: 1 | -1) => void;
  onSplit: () => void;
  /** Забути записаний час рядка: лишиться той, що видно в Аркуші; `null` — і так з Аркуша. */
  onReset: (() => void) | null;
  onNote: (midi: number) => void;
  /** Стерти ноту, а без неї — сказати складу мовчати чи знову звучати (`SONG-212`); `null` — нічого. */
  onDel: { label: string; act: () => void } | null;
  onLeft: () => void;
  onRight: () => void;
  onUndo: () => void;
  /** Вікно слова. */
  word: ReactNode;
};

export function VocalKeypad(p: Props) {
  const next = GRIDS[(GRIDS.findIndex((g) => g.ticks === p.grid) + 1) % GRIDS.length];
  return (
    <Keypad
      label="Клавіатура вокалу"
      input={
        <div className="flex h-full flex-col">
          <div className={cn("shrink-0 border-b border-stone-300/70", p.take && "pointer-events-none")}>{p.word}</div>
          <div className="mx-auto flex w-full max-w-xl shrink-0 gap-0.5 px-1">
            <Step label="раніше" disabled={!p.picked} onClick={() => p.onMove(-1)} icon={<MoveLeft className="size-5" />} />
            <Step label="пізніше" disabled={!p.picked} onClick={() => p.onMove(1)} icon={<MoveRight className="size-5" />} />
            <Step label="коротше" disabled={!p.picked} onClick={() => p.onStretch(-1)} icon={<Minus className="size-5" />} />
            <Step label="довше" disabled={!p.picked} onClick={() => p.onStretch(1)} icon={<Plus className="size-5" />} />
            <Step label="крок" onClick={() => p.setGrid(next.ticks)} icon={<span className="text-base font-semibold">{GRIDS.find((g) => g.ticks === p.grid)?.name}</span>} />
            <Step label="розспів" disabled={!p.picked} onClick={p.onSplit} icon={<Spline className="size-5" />} />
            <Step label="скинути час" disabled={!p.onReset} onClick={() => p.onReset?.()} icon={<RotateCcw className="size-5" />} />
          </div>
          <div className="min-h-0 flex-1 border-t border-stone-300/70">
            {p.take ? <TapPad {...p.take} /> : <Piano midi={p.midi} near={p.near} chord={p.chord} flats={p.flats} onNote={p.onNote} />}
          </div>
        </div>
      }
    >
      <button type="button" className={ACTION} onClick={p.onUndo} aria-label="Скасувати" title="Скасувати">
        <Undo2 className="size-5" />
      </button>
      <button type="button" className={cn(ACTION, "text-lg tracking-wide")} disabled={!p.onDel} onClick={() => p.onDel?.act()} aria-label={p.onDel?.label ?? "Стерти ноту"} title={p.onDel?.label}>
        DEL
      </button>
      <button type="button" className={ACTION} onClick={p.onLeft} aria-label="Попередній склад">
        <ArrowLeft className="size-6" />
      </button>
      <button type="button" className={ACTION} onClick={p.onRight} aria-label="Наступний склад">
        <ArrowRight className="size-6" />
      </button>
    </Keypad>
  );
}

/** Кнопка кроку: значок і слово під ним. */
function Step({ label, icon, disabled, onClick }: { label: string; icon: ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex h-11 min-w-0 flex-auto touch-manipulation flex-col items-center justify-center gap-0.5 rounded-lg text-stone-700 active:bg-black/10 disabled:opacity-35"
    >
      <span className="flex h-5 items-center">{icon}</span>
      <span className="w-full truncate text-center text-[10px] leading-3">{label}</span>
    </button>
  );
}

/**
 * Кнопка тапу — на місці піаніно й такої ж висоти: у неї влучають, не дивлячись.
 * На ній — склад, який стане під голку. Рахує натиск, а не відпускання: інакше
 * склад спізнювався б на довжину дотику.
 */
function TapPad({ next, tapped, onTap }: Take) {
  return (
    <button
      type="button"
      disabled={next === null}
      onPointerDown={(e) => e.button === 0 && onTap(e.timeStamp)}
      className="flex h-full w-full touch-none flex-col items-center justify-center gap-1 select-none [-webkit-touch-callout:none] active:brightness-90 disabled:opacity-50"
      style={{ background: CURSOR, color: INK }}
    >
      <span className="text-4xl leading-tight font-semibold">{next ?? "Склади скінчились"}</span>
      <span className="text-xs">{next === null ? "■ — записати в пісню" : tapped ? "тапніть, коли він починається" : "перший склад — тапніть, коли він починається"}</span>
      <span className="hidden text-[10px] text-black/55 pointer-fine:block">Enter</span>
    </button>
  );
}

const WHITE_PX = 42;
const BLACK_PX = 30;
const keys = Array.from({ length: KEYS.hi - KEYS.lo + 1 }, (_, i) => KEYS.lo + i);
const whites = keys.filter((m) => !isBlackKey(m));
/** Лівий край клавіші: біла — за порядком, чорна — на межі білих. */
const leftOf = (midi: number) => whites.filter((m) => m < midi).length * WHITE_PX - (isBlackKey(midi) ? BLACK_PX / 2 : 0);

/** Піаніно: ноти акорду, що звучить під складом, — з крапкою; нота складу — своїм кольором. */
function Piano({ midi, near, chord, flats, onNote }: Pick<Props, "midi" | "near" | "chord" | "flats" | "onNote">) {
  const box = useRef<HTMLDivElement>(null);
  // Потрібна клавіша поза видимим — підгорнути; видима — клавіатура стоїть, щоб палець не промахнувся.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const left = leftOf(near);
    if (left < el.scrollLeft + WHITE_PX || left > el.scrollLeft + el.clientWidth - 2 * WHITE_PX) el.scrollTo({ left: left - (el.clientWidth - WHITE_PX) / 2 });
  }, [near]);
  return (
    <div ref={box} className="h-full overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none]" role="group" aria-label="Ноти">
      <div className="relative mx-auto h-full" style={{ width: whites.length * WHITE_PX }}>
        {[...whites, ...keys.filter(isBlackKey)].map((m) => {
          const black = isBlackKey(m);
          return (
            <button
              key={m}
              type="button"
              onClick={() => onNote(m)}
              aria-label={`${noteName(m, flats)}${Math.floor(m / 12) - 1}`}
              aria-pressed={m === midi}
              className={cn(
                "absolute top-0 flex touch-manipulation flex-col items-center justify-end gap-1 rounded-b-md border border-stone-400 pb-1.5 text-[11px] leading-none",
                black ? "z-[1] h-3/5 bg-stone-700 text-stone-200 active:bg-stone-500" : "h-full bg-white text-stone-500 active:bg-stone-200",
              )}
              style={{ left: leftOf(m), width: black ? BLACK_PX : WHITE_PX, ...(m === midi && { background: noteColor(m), color: INK, boxShadow: `inset 0 0 0 2px ${INK}` }) }}
            >
              {chord.includes(m % 12) && <span className={cn("size-1.5 rounded-full", black && m !== midi ? "bg-amber-300" : "bg-[#1e3a8a]")} />}
              {!black && `${noteName(m, flats)}${m % 12 ? "" : Math.floor(m / 12) - 1}`}
            </button>
          );
        })}
      </div>
    </div>
  );
}
