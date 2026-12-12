/**
 * Клавіатура редактора для Акіма (`SONG-139`, `SONG-140`) — знизу, лише в
 * правці, у стилі табулатурних редакторів (скрін Германа 2026-12-12):
 *
 *   𝅗𝅥 ♩ ♪ 𝅘𝅥𝅯 𝅘𝅥𝅰 ♩. ♪. ³ ³        ← тривалість ноти, що поставить тап по ладу
 *   0 1 2 3 4 5 6 7 8 …  x      ← шість рядів — шість струн, e згори; лад 0–24 і x;
 *   …                             ряди гортаються вбік разом
 *   ⌄  ↶  DEL  ←  →             ← сховати клавіатуру, скасувати, стерти колонку, курсор
 */
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { noteShape, TAB_STRINGS } from "../../model";
import { CURSOR } from "./TabStaff";

/** Тривалості на клавіатурі — тіки `TICKS` (1/4 — 96). */
const DURATIONS: { ticks: number; name: string }[] = [
  { ticks: 192, name: "1/2" },
  { ticks: 96, name: "1/4" },
  { ticks: 48, name: "1/8" },
  { ticks: 24, name: "1/16" },
  { ticks: 12, name: "1/32" },
  { ticks: 144, name: "1/4 з крапкою" },
  { ticks: 72, name: "1/8 з крапкою" },
  { ticks: 32, name: "1/8 тріоль" },
  { ticks: 16, name: "1/16 тріоль" },
];
const FRETS = [...Array.from({ length: 25 }, (_, n) => String(n)), "x"];
const PAD_BG = "#e4e6f3";
/** Лінія струни через ряд ладів — як на стані. */
const STRING_LINE = "linear-gradient(transparent calc(50% - 0.5px), rgb(120 113 108 / 0.45) calc(50% - 0.5px), rgb(120 113 108 / 0.45) calc(50% + 0.5px), transparent calc(50% + 0.5px))";
const ACTION = "flex h-11 flex-1 touch-manipulation items-center justify-center rounded-lg text-stone-700 active:bg-black/10 disabled:opacity-35";

type Props = {
  open: boolean;
  setOpen: (open: boolean) => void;
  dur: number;
  onDur: (ticks: number) => void;
  /** Лад на кожній струні в колонці курсора (`null` — порожньо); курсора немає — `null`. */
  frets: (string | null)[] | null;
  onFret: (string: number, fret: string) => void;
  onDel: () => void;
  onLeft: () => void;
  onRight: () => void;
  onUndo: () => void;
};

export function TabKeypad({ open, setOpen, dur, onDur, frets, onFret, onDel, onLeft, onRight, onUndo }: Props) {
  const picked = frets !== null;
  return (
    <div className="shrink-0 border-t border-stone-300" style={{ background: PAD_BG, paddingBottom: "env(safe-area-inset-bottom)" }} aria-label="Клавіатура табів">
      {open && (
        <>
          <div className="overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
            <div className="w-max min-w-full">
              {TAB_STRINGS.map((name, s) => (
                <div key={name + s} className="flex" style={{ background: STRING_LINE }} role="group" aria-label={`Струна ${name}`}>
                  {FRETS.map((fret) => {
                    const on = frets?.[s] === fret;
                    return (
                      <button
                        key={fret}
                        type="button"
                        disabled={!picked}
                        onClick={() => onFret(s, fret)}
                        aria-label={`Струна ${name}, лад ${fret}`}
                        aria-pressed={on}
                        className="flex h-9 w-10 shrink-0 touch-manipulation items-center justify-center disabled:opacity-40"
                      >
                        <span className="rounded-md px-1.5 text-[19px] leading-7 text-stone-700" style={{ background: on ? CURSOR : PAD_BG }}>
                          {fret}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <div className="flex border-t border-stone-300/70 px-1" role="radiogroup" aria-label="Тривалість ноти">
            {DURATIONS.map(({ ticks, name }) => (
              <button
                key={ticks}
                type="button"
                role="radio"
                aria-checked={dur === ticks}
                aria-label={name}
                title={name}
                onClick={() => onDur(ticks)}
                className="flex h-11 flex-1 touch-manipulation items-center justify-center rounded-md"
                style={{ background: dur === ticks ? CURSOR : undefined }}
              >
                <NoteIcon ticks={ticks} />
              </button>
            ))}
          </div>
        </>
      )}
      <div className="flex items-center gap-1 border-t border-stone-300/70 px-1">
        <button type="button" className={ACTION} onClick={() => setOpen(!open)} aria-label={open ? "Сховати клавіатуру" : "Показати клавіатуру"}>
          {open ? <ChevronDown className="size-6" /> : <ChevronUp className="size-6" />}
        </button>
        <button type="button" className={ACTION} onClick={onUndo} aria-label="Скасувати" title="Скасувати">
          <Undo2 className="size-5" />
        </button>
        <button type="button" className={cn(ACTION, "text-lg tracking-wide")} disabled={!picked || frets.every((f) => f === null)} onClick={onDel} aria-label="Стерти колонку">
          DEL
        </button>
        <button type="button" className={ACTION} onClick={onLeft} aria-label="Курсор ліворуч">
          <ArrowLeft className="size-6" />
        </button>
        <button type="button" className={ACTION} onClick={onRight} aria-label="Курсор праворуч">
          <ArrowRight className="size-6" />
        </button>
      </div>
    </div>
  );
}

/** Нота тривалості: голівка, штиль, прапорці; половинна — порожня голівка; крапка; тріоль — «3». */
function NoteIcon({ ticks }: { ticks: number }) {
  const { base, dotted, triplet } = noteShape(ticks);
  const flags = base >= 96 ? 0 : Math.round(Math.log2(96 / base));
  return (
    <svg viewBox="0 0 24 28" className="h-7 w-6 text-stone-800" aria-hidden>
      <ellipse cx="8" cy="22" rx="4.6" ry="3.3" transform="rotate(-20 8 22)" fill={base >= 192 ? "none" : "currentColor"} stroke="currentColor" strokeWidth={base >= 192 ? 1.4 : 0} />
      <line x1="12.3" y1="21" x2="12.3" y2="3" stroke="currentColor" strokeWidth="1.4" />
      {Array.from({ length: flags }, (_, k) => (
        <path key={k} d={`M12.3 ${3 + k * 4.5} q 5 3 4.5 8`} fill="none" stroke="currentColor" strokeWidth="1.6" />
      ))}
      {dotted && <circle cx="17.5" cy="22" r="1.7" fill="currentColor" />}
      {triplet && (
        <text x="19" y="9" fontSize="8" fontStyle="italic" fill="currentColor">
          3
        </text>
      )}
    </svg>
  );
}
