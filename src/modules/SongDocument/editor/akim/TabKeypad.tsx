/**
 * Клавіатура редактора для Акіма (`SONG-139`, `SONG-140`, `SONG-143`) — знизу,
 * лише в правці, у стилі табулатурних редакторів (скріни Германа 2026-12-12 і
 * 2026-12-13). Дві панелі над нижнім рядом, перемикає «≡»:
 *
 *   лади:                                 функції:
 *   0 1 2 3 4 5 6 7 8 …  x                Копіювати · Вставити · Очистити · Повторити
 *   … (шість рядів — шість струн)         такт        такт       такт       попередній
 *   𝅗𝅥 ♩ ♪ 𝅘𝅥𝅯 𝅘𝅥𝅰 ♩. ♪. ³ ³ ⁵             бенд  реліз  вібрато  |:  :|
 *                                         P.M.  /  \
 *   ⌄  ≡  ↶  𝄾  DEL  ←  →                 ← сховати, панель, скасувати, пауза, стерти колонку, курсор
 *
 * Виділені такти (`SONG-147`) — дії з ними замість такту курсора; вставка
 * поверх нот перепитує тут же, у панелі (`SONG-148`).
 */
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp, Menu, Undo2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { noteShape, QUINT, TAB_STRINGS, type TabEffect } from "../../model";
import { barsWord } from "./shared";
import { CURSOR, RestGlyph } from "./TabStaff";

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
  { ticks: QUINT, name: "1/16 квінтоль" },
];
const FRETS = [...Array.from({ length: 25 }, (_, n) => String(n)), "x"];
const PAD_BG = "#e4e6f3";
/** Лінія струни через ряд ладів — як на стані. */
const STRING_LINE = "linear-gradient(transparent calc(50% - 0.5px), rgb(120 113 108 / 0.45) calc(50% - 0.5px), rgb(120 113 108 / 0.45) calc(50% + 0.5px), transparent calc(50% + 0.5px))";
const ACTION = "flex h-11 flex-1 touch-manipulation items-center justify-center rounded-lg text-stone-700 active:bg-black/10 disabled:opacity-35";
/** Висота панелі — як у ладів із тривалостями: перемикання не зсуває пісню. */
const PANEL_PX = 6 * 36 + 45;

/** Що вміє панель функцій зараз і що на ній натиснули (`SONG-143`–`SONG-145`, `SONG-147`, `SONG-148`). */
export type TabTools = {
  /** Курсор є — дії з тактом можна. */
  bar: boolean;
  /** Скільки тактів виділено: копіювати й очистити — їх, а не такт курсора. */
  selected: number;
  /** Скільки тактів скопійовано. */
  clipBars: number;
  canPaste: boolean;
  canRepeatPrev: boolean;
  /** Прийоми вибраної ноти; `null` — ноти під курсором на вибраній струні немає. */
  effects: readonly TabEffect[] | null;
  /** Повтори такту курсора. */
  repeats: { start: boolean; end: boolean };
  onCopy: () => void;
  onPaste: () => void;
  onClear: () => void;
  onRepeatPrev: () => void;
  onEffect: (effect: TabEffect) => void;
  onRepeat: (side: "start" | "end") => void;
  /** Вставка поверх нот чи не вся влазить — перепитати замість панелі. */
  confirm: { text: string; onYes: () => void; onNo: () => void } | null;
};

type Props = {
  open: boolean;
  setOpen: (open: boolean) => void;
  dur: number;
  onDur: (ticks: number) => void;
  /** Лад на кожній струні в колонці курсора (`null` — порожньо); курсора немає — `null`. */
  frets: (string | null)[] | null;
  onFret: (string: number, fret: string) => void;
  /** Колонка курсора — пауза (DEL її стирає). */
  rest: boolean;
  /** Пауза вибраної тривалості в колонку курсора (`SONG-149`). */
  onRest: () => void;
  onDel: () => void;
  onLeft: () => void;
  onRight: () => void;
  onUndo: () => void;
  tools: TabTools;
};

export function TabKeypad({ open, setOpen, dur, onDur, frets, onFret, rest, onRest, onDel, onLeft, onRight, onUndo, tools }: Props) {
  const [panel, setPanel] = useState<"frets" | "tools">("frets");
  const picked = frets !== null;
  return (
    <div className="shrink-0 border-t border-stone-300" style={{ background: PAD_BG, paddingBottom: "env(safe-area-inset-bottom)" }} aria-label="Клавіатура табів">
      {open && panel === "frets" && (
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
                className="flex h-11 min-w-0 flex-1 touch-manipulation items-center justify-center rounded-md"
                style={{ background: dur === ticks ? CURSOR : undefined }}
              >
                <NoteIcon ticks={ticks} />
              </button>
            ))}
          </div>
        </>
      )}
      {open && panel === "tools" && <ToolsPanel tools={tools} />}
      <div className="flex items-center gap-1 border-t border-stone-300/70 px-1">
        <button type="button" className={ACTION} onClick={() => setOpen(!open)} aria-label={open ? "Сховати клавіатуру" : "Показати клавіатуру"}>
          {open ? <ChevronDown className="size-6" /> : <ChevronUp className="size-6" />}
        </button>
        <button
          type="button"
          className={ACTION}
          onClick={() => (setPanel(panel === "tools" ? "frets" : "tools"), setOpen(true))}
          aria-label="Функції"
          aria-pressed={open && panel === "tools"}
          title="Функції"
          style={{ background: open && panel === "tools" ? CURSOR : undefined }}
        >
          <Menu className="size-6" />
        </button>
        <button type="button" className={ACTION} onClick={onUndo} aria-label="Скасувати" title="Скасувати">
          <Undo2 className="size-5" />
        </button>
        <button type="button" className={ACTION} disabled={!picked} onClick={onRest} aria-label="Пауза" title="Пауза вибраної тривалості">
          <RestIcon ticks={dur} />
        </button>
        <button type="button" className={cn(ACTION, "text-lg tracking-wide")} disabled={!picked || (!rest && frets.every((f) => f === null))} onClick={onDel} aria-label="Стерти колонку">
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

/** Функції (`SONG-143`–`SONG-145`): дії з тактом курсора чи виділеними, прийоми вибраної ноти, повтори такту. */
function ToolsPanel({ tools: t }: { tools: TabTools }) {
  const effect = (e: TabEffect, label: string, icon: ReactNode) => (
    <Tool key={e} label={label} on={!!t.effects?.includes(e)} disabled={!t.effects} onClick={() => t.onEffect(e)}>
      {icon}
    </Tool>
  );
  if (t.confirm)
    return (
      <div role="alertdialog" aria-label="Вставити поверх?" className="flex flex-col justify-center gap-3 px-4" style={{ height: PANEL_PX }}>
        <p className="text-[15px] leading-snug text-stone-800">{t.confirm.text}</p>
        <div className="flex gap-2">
          <button type="button" className="h-11 flex-1 touch-manipulation rounded-lg bg-primary font-semibold text-primary-foreground active:opacity-80" onClick={t.confirm.onYes}>
            Вставити
          </button>
          <button type="button" className="h-11 flex-1 touch-manipulation rounded-lg bg-black/5 text-stone-700 active:bg-black/10" onClick={t.confirm.onNo}>
            Залишити як є
          </button>
        </div>
      </div>
    );
  const some = t.bar || t.selected > 0;
  return (
    <div className="grid grid-rows-3" style={{ height: PANEL_PX }}>
      <div className="grid grid-cols-4">
        <Tool label={t.selected ? `Копіювати ${barsWord(t.selected)}` : "Копіювати такт"} disabled={!some} onClick={t.onCopy} text />
        <Tool label={t.clipBars > 1 ? `Вставити ${barsWord(t.clipBars)}` : "Вставити такт"} disabled={!t.bar || !t.canPaste} onClick={t.onPaste} text />
        <Tool label={t.selected ? `Очистити ${barsWord(t.selected)}` : "Очистити такт"} disabled={!some} onClick={t.onClear} text />
        <Tool label="Повторити попередній такт" disabled={!t.canRepeatPrev} onClick={t.onRepeatPrev} text>
          Повторити попередній
        </Tool>
      </div>
      <div className="grid grid-cols-5">
        {effect("bend", "Бенд", <Glyph d="M5 24 Q15 24 15 6 M11 11 L15 5 L19 11" />)}
        {effect("release", "Реліз", <Glyph d="M5 6 Q15 6 15 24 M11 19 L15 25 L19 19" />)}
        {effect("vibrato", "Вібрато", <Glyph d="M2 15 q3 -4 6 0 t6 0 t6 0 t6 0" />)}
        <Tool label="Початок повтору" on={t.repeats.start} disabled={!t.bar} onClick={() => t.onRepeat("start")}>
          <RepeatIcon side="start" />
        </Tool>
        <Tool label="Кінець повтору" on={t.repeats.end} disabled={!t.bar} onClick={() => t.onRepeat("end")}>
          <RepeatIcon side="end" />
        </Tool>
      </div>
      <div className="grid grid-cols-5">
        {effect("pm", "Глушіння долонею (P.M.)", <span className="text-xl font-medium">P.M.</span>)}
        {effect("slide-up", "Слайд угору", <Glyph d="M4 24 L26 6" />)}
        {effect("slide-down", "Слайд униз", <Glyph d="M4 6 L26 24" />)}
      </div>
    </div>
  );
}

/** Кнопка панелі функцій: значок чи напис; натиснута — під кольором курсора. */
function Tool({ label, on, disabled, onClick, text, children }: { label: string; on?: boolean; disabled?: boolean; onClick: () => void; text?: boolean; children?: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn("m-0.5 flex touch-manipulation items-center justify-center rounded-lg text-stone-700 active:bg-black/10 disabled:opacity-35", text && "whitespace-pre-line px-1 text-center text-[15px] leading-tight")}
      style={{ background: on ? CURSOR : undefined }}
    >
      {children ?? (text ? label.replace(" ", "\n") : null)}
    </button>
  );
}

const Glyph = ({ d }: { d: string }) => (
  <svg viewBox="0 0 30 30" className="size-8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

function RepeatIcon({ side }: { side: "start" | "end" }) {
  const flip = side === "end" ? "translate(30 0) scale(-1 1)" : undefined;
  return (
    <svg viewBox="0 0 30 30" className="size-8" aria-hidden>
      <g transform={flip} fill="currentColor">
        <rect x="8" y="4" width="3.5" height="22" />
        <rect x="14" y="4" width="1.4" height="22" />
        <circle cx="19.5" cy="11.5" r="2" />
        <circle cx="19.5" cy="18.5" r="2" />
      </g>
    </svg>
  );
}

/** Пауза вибраної тривалості — значок кнопки «пауза»; тріоль — «3», квінтоль — «5». */
function RestIcon({ ticks }: { ticks: number }) {
  const { base, dotted, tuplet } = noteShape(ticks);
  return (
    <span className="relative inline-flex">
      <RestGlyph base={base} dotted={dotted} ledger />
      {tuplet > 0 && <span className="absolute -right-2 -top-1 text-[10px] italic text-stone-700">{tuplet}</span>}
    </span>
  );
}

/** Нота тривалості: голівка, штиль, прапорці; половинна — порожня голівка; крапка; тріоль — «3», квінтоль — «5». */
function NoteIcon({ ticks }: { ticks: number }) {
  const { base, dotted, tuplet } = noteShape(ticks);
  const flags = base >= 96 ? 0 : Math.round(Math.log2(96 / base));
  return (
    <svg viewBox="0 0 24 28" className="h-7 w-6 text-stone-800" aria-hidden>
      <ellipse cx="8" cy="22" rx="4.6" ry="3.3" transform="rotate(-20 8 22)" fill={base >= 192 ? "none" : "currentColor"} stroke="currentColor" strokeWidth={base >= 192 ? 1.4 : 0} />
      <line x1="12.3" y1="21" x2="12.3" y2="3" stroke="currentColor" strokeWidth="1.4" />
      {Array.from({ length: flags }, (_, k) => (
        <path key={k} d={`M12.3 ${3 + k * 4.5} q 5 3 4.5 8`} fill="none" stroke="currentColor" strokeWidth="1.6" />
      ))}
      {dotted && <circle cx="17.5" cy="22" r="1.7" fill="currentColor" />}
      {tuplet > 0 && (
        <text x="19" y="9" fontSize="8" fontStyle="italic" fill="currentColor">
          {tuplet}
        </text>
      )}
    </svg>
  );
}
