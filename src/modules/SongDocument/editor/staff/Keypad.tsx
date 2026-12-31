/**
 * Низ редакторів доріжок — один на таби, кахон і вокал (`SONG-206`): рядки
 * стоять на тих самих місцях і такі самі заввишки, хоч який інструмент.
 *
 *   ┌ поле введення: лади · чверть · слово, крок і піаніно ┐  ← правка (`Keypad`), `INPUT_HEIGHT`
 *   │ ≡  ↶  𝄾  DEL  ←  →                                   │  ← дії
 *   ├──────────────────────────────────────────────────────┤
 *   │ ⌄  ● Запис  🪄                       ⌖  ↻  ⏱  ♩  ▶    │  ← програвач (`PlayRow`): і в читанні
 *   └──────────────────────────────────────────────────────┘
 *
 * «⌄» ховає все, крім рядка програвача: він найнижчий, тож ні режим, ні схована
 * клавіатура його не зсувають.
 */
import type { ReactNode } from "react";
import { ChevronDown, ChevronUp, Circle, WandSparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { PAD_BG, PLAY_BUTTON } from "./shared";

/** Висота поля введення; на низькому екрані (телефон лежачи) — менша, щоб лишились такти. */
const INPUT_HEIGHT = "min(204px, 45dvh)";

/** Клавіатура правки. `input` займає всю висоту поля, `children` — кнопки ряду дій (`ACTION`). */
export function Keypad({ label, input, children }: { label: string; input: ReactNode; children: ReactNode }) {
  return (
    <div className="shrink-0 border-t border-stone-300" style={{ background: PAD_BG }} role="group" aria-label={label}>
      <div data-keypad-input="" className="overflow-hidden" style={{ height: INPUT_HEIGHT }}>
        {input}
      </div>
      <div className="border-t border-stone-300/70">
        <div className="mx-auto flex max-w-xl items-center gap-1 px-1">{children}</div>
      </div>
    </div>
  );
}

type PlayRowProps = {
  /** Правка: сховати чи показати клавіатуру. */
  keypad?: { open: boolean; setOpen: (open: boolean) => void };
  /** Запис (вокал): чи йде, і почати або закінчити; `onToggle: null` — писати нічого. */
  record?: { on: boolean; onToggle: (() => void) | null };
  /** Вокал: побудувати голос з мелодії (`SONG-213`). */
  build?: () => void;
  /** Кнопки програвача (`StaffPlay`). */
  children: ReactNode;
};

/** Рядок програвача й запису — найнижчий у вигляді, у читанні теж. */
export function PlayRow({ keypad, record, build, children }: PlayRowProps) {
  return (
    <div data-play-row="" className="shrink-0 border-t border-stone-300" style={{ background: PAD_BG, paddingBottom: "env(safe-area-inset-bottom)" }} role="group" aria-label="Програвач">
      <div className="mx-auto flex h-10 max-w-xl items-center gap-1 px-1">
        {keypad && (
          <button type="button" className={PLAY_BUTTON} onClick={() => keypad.setOpen(!keypad.open)} aria-expanded={keypad.open} aria-label={keypad.open ? "Сховати клавіатуру" : "Показати клавіатуру"}>
            {keypad.open ? <ChevronDown className="size-6" /> : <ChevronUp className="size-6" />}
          </button>
        )}
        {record && (
          <button
            type="button"
            className={cn("flex h-9 min-w-9 touch-manipulation items-center justify-center gap-1.5 rounded-lg px-2 text-sm text-stone-700 active:bg-black/10 disabled:opacity-35", record.on && "bg-red-600/20")}
            disabled={!record.onToggle}
            onClick={() => record.onToggle?.()}
            aria-pressed={record.on}
            aria-label="Запис"
            title={record.on ? "Закінчити запис" : "Записати ритм тапами"}
          >
            <Circle className="size-4 shrink-0 fill-red-600 stroke-red-600" />
            <span className="truncate">Запис</span>
          </button>
        )}
        {build && (
          <button type="button" className={PLAY_BUTTON} onClick={build} aria-label="Побудувати голос з мелодії" title="Побудувати голос з мелодії">
            <WandSparkles className="size-5" />
          </button>
        )}
        <span className="flex-1" />
        {children}
      </div>
    </div>
  );
}
