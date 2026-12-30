/**
 * Клавіатура редакторів табів, кахона й гітари (`SONG-139`, `SONG-140`,
 * `SONG-143`, `SONG-158`, `SONG-210`) — лише в правці, у стилі табулатурних
 * редакторів (скріни Германа 2026-12-12 і 2026-12-13). Будова й висота — спільні з вокалом (`Keypad`); у
 * полі введення — дві панелі, перемикає «≡»:
 *
 *   введення:                             функції:
 *   таби — шість рядів ладів (`TabFrets`)  Копіювати · Вставити · Очистити · Повторити
 *   ударні — чверть сіткою (`BeatGrid`)    такт        такт       такт       попередній
 *   𝅗𝅥 ♩ ♪ 𝅘𝅥𝅯 𝅘𝅥𝅰 ♩. ♪. ³ ³ ⁵  (лише таби)  (таби) бенд  реліз  вібрато  |:  :|
 *                                         (таби) P.M.  /  \    ударні — лише |:  :|
 *   ≡  ▦  ↶  𝄾  DEL  ←  →                 ← панель, патерни (ударні, гітара), скасувати, пауза (лише таби), стерти колонку, курсор
 *
 * Виділені такти (`SONG-147`) — дії з ними замість такту курсора; вставка
 * поверх нот перепитує тут же, у панелі (`SONG-148`). «▦» — третя панель:
 * патерни користувача (`PAT-3`), вставка з неї перепитує так само.
 */
import { ArrowLeft, ArrowRight, LayoutGrid, Menu, Undo2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { noteShape, QUINT, type TabEffect } from "../../model";
import { Keypad } from "./Keypad";
import { RestGlyph } from "./parts";
import { ACTION, barsWord, CURSOR } from "./shared";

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

/** Що вміє панель функцій зараз і що на ній натиснули (`SONG-143`–`SONG-145`, `SONG-147`, `SONG-148`). */
export type StaffTools = {
  /** Курсор є — дії з тактом можна. */
  bar: boolean;
  /** Скільки тактів виділено: копіювати й очистити — їх, а не такт курсора. */
  selected: number;
  /** Скільки тактів скопійовано. */
  clipBars: number;
  canPaste: boolean;
  canRepeatPrev: boolean;
  /**
   * Прийоми вибраної ноти табів; `null` — ноти під курсором на вибраній струні
   * немає; `undefined` — прийомів у цього виду немає (ударні): їхніх рядів
   * у панелі немає.
   */
  effects?: readonly TabEffect[] | null;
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
  /** Назва клавіатури для читалок екрана: «Клавіатура табів». */
  label: string;
  /** Введення нот над тривалостями: лади (`TabFrets`) чи сітка чверті (`BeatGrid`). */
  input: ReactNode;
  /** Тривалості й пауза (`SONG-149`) — лише в табів: в ударних (ваншоти) ряду тривалостей і кнопки паузи немає. */
  durations?: { dur: number; onDur: (ticks: number) => void; onRest: () => void };
  /** Курсор є — пауза й DEL доступні. */
  picked: boolean;
  /** У колонці курсора щось є — DEL є що стерти. */
  filled: boolean;
  onDel: () => void;
  onLeft: () => void;
  onRight: () => void;
  onUndo: () => void;
  tools: StaffTools;
  /** Панель патернів (`PatternPicker`); немає — у цього виду їх немає, і кнопки теж. */
  patterns?: ReactNode;
};

export function StaffKeypad({ label, input, durations, picked, filled, onDel, onLeft, onRight, onUndo, tools, patterns }: Props) {
  /** Що в полі введення замість нот. */
  const [panel, setPanel] = useState<"tools" | "patterns" | null>(null);
  const toggle = (to: "tools" | "patterns") => setPanel(panel === to ? null : to);
  return (
    <Keypad
      label={label}
      input={
        panel && tools.confirm ? (
          <Confirm {...tools.confirm} />
        ) : panel === "tools" ? (
          <ToolsPanel tools={tools} />
        ) : panel === "patterns" && patterns ? (
          patterns
        ) : (
          <div className="flex h-full flex-col">
            <div className="min-h-0 flex-1">{input}</div>
            {durations && (
              <div className="border-t border-stone-300/70">
                <div className="mx-auto flex max-w-xl px-1" role="radiogroup" aria-label="Тривалість ноти">
                  {DURATIONS.map(({ ticks, name }) => (
                    <button
                      key={ticks}
                      type="button"
                      role="radio"
                      aria-checked={durations.dur === ticks}
                      aria-label={name}
                      title={name}
                      onClick={() => durations.onDur(ticks)}
                      className="flex h-9 min-w-0 flex-1 touch-manipulation items-center justify-center rounded-md"
                      style={{ background: durations.dur === ticks ? CURSOR : undefined }}
                    >
                      <NoteIcon ticks={ticks} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      }
    >
      <button type="button" className={ACTION} onClick={() => toggle("tools")} aria-label="Функції" aria-pressed={panel === "tools"} title="Функції" style={{ background: panel === "tools" ? CURSOR : undefined }}>
        <Menu className="size-6" />
      </button>
      {patterns && (
        <button type="button" className={ACTION} onClick={() => toggle("patterns")} aria-label="Патерни" aria-pressed={panel === "patterns"} title="Патерни" style={{ background: panel === "patterns" ? CURSOR : undefined }}>
          <LayoutGrid className="size-5" />
        </button>
      )}
      <button type="button" className={ACTION} onClick={onUndo} aria-label="Скасувати" title="Скасувати">
        <Undo2 className="size-5" />
      </button>
      {durations && (
        <button type="button" className={ACTION} disabled={!picked} onClick={durations.onRest} aria-label="Пауза" title="Пауза вибраної тривалості">
          <RestIcon ticks={durations.dur} />
        </button>
      )}
      <button type="button" className={cn(ACTION, "text-lg tracking-wide")} disabled={!picked || !filled} onClick={onDel} aria-label="Стерти під курсором">
        DEL
      </button>
      <button type="button" className={ACTION} onClick={onLeft} aria-label="Курсор ліворуч">
        <ArrowLeft className="size-6" />
      </button>
      <button type="button" className={ACTION} onClick={onRight} aria-label="Курсор праворуч">
        <ArrowRight className="size-6" />
      </button>
    </Keypad>
  );
}

/** Функції (`SONG-143`–`SONG-145`): дії з тактом курсора чи виділеними, прийоми вибраної ноти табів, повтори такту. */
function ToolsPanel({ tools: t }: { tools: StaffTools }) {
  const effect = (e: TabEffect, label: string, icon: ReactNode) => (
    <Tool key={e} label={label} on={!!t.effects?.includes(e)} disabled={!t.effects} onClick={() => t.onEffect(e)}>
      {icon}
    </Tool>
  );
  const some = t.bar || t.selected > 0;
  return (
    <div className={cn("mx-auto grid h-full max-w-xl", t.effects === undefined ? "grid-rows-2" : "grid-rows-3")}>
      <div className="grid grid-cols-4">
        <Tool label={t.selected ? `Копіювати ${barsWord(t.selected)}` : "Копіювати такт"} disabled={!some} onClick={t.onCopy} text />
        <Tool label={t.clipBars > 1 ? `Вставити ${barsWord(t.clipBars)}` : "Вставити такт"} disabled={!t.bar || !t.canPaste} onClick={t.onPaste} text />
        <Tool label={t.selected ? `Очистити ${barsWord(t.selected)}` : "Очистити такт"} disabled={!some} onClick={t.onClear} text />
        <Tool label="Повторити попередній такт" disabled={!t.canRepeatPrev} onClick={t.onRepeatPrev} text>
          Повторити попередній
        </Tool>
      </div>
      <div className="grid grid-cols-5">
        {t.effects !== undefined && (
          <>
            {effect("bend", "Бенд", <Glyph d="M5 24 Q15 24 15 6 M11 11 L15 5 L19 11" />)}
            {effect("release", "Реліз", <Glyph d="M5 6 Q15 6 15 24 M11 19 L15 25 L19 19" />)}
            {effect("vibrato", "Вібрато", <Glyph d="M2 15 q3 -4 6 0 t6 0 t6 0 t6 0" />)}
          </>
        )}
        <Tool label="Початок повтору" on={t.repeats.start} disabled={!t.bar} onClick={() => t.onRepeat("start")}>
          <RepeatIcon side="start" />
        </Tool>
        <Tool label="Кінець повтору" on={t.repeats.end} disabled={!t.bar} onClick={() => t.onRepeat("end")}>
          <RepeatIcon side="end" />
        </Tool>
      </div>
      {t.effects !== undefined && (
        <div className="grid grid-cols-5">
          {effect("pm", "Глушіння долонею (P.M.)", <span className="text-xl font-medium">P.M.</span>)}
          {effect("slide-up", "Слайд угору", <Glyph d="M4 24 L26 6" />)}
          {effect("slide-down", "Слайд униз", <Glyph d="M4 6 L26 24" />)}
        </div>
      )}
    </div>
  );
}

/** Вставка поверх нот чи не вся влазить (`SONG-148`) — питання на місці панелі, з якої вставляли. */
function Confirm({ text, onYes, onNo }: NonNullable<StaffTools["confirm"]>) {
  return (
    <div role="alertdialog" aria-label="Вставити поверх?" className="mx-auto flex h-full max-w-xl flex-col justify-center gap-3 px-4">
      <p className="text-[15px] leading-snug text-stone-800">{text}</p>
      <div className="flex gap-2">
        <button type="button" className="h-11 flex-1 touch-manipulation rounded-lg bg-primary font-semibold text-primary-foreground active:opacity-80" onClick={onYes}>
          Вставити
        </button>
        <button type="button" className="h-11 flex-1 touch-manipulation rounded-lg bg-black/5 text-stone-700 active:bg-black/10" onClick={onNo}>
          Залишити як є
        </button>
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
