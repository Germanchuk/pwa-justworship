/**
 * Спільне для редакторів доріжок (таби на стані, ударні й гітара сіткою кроків), що не
 * компонент (швидке оновлення Vite хоче в файлах компонентів лише компоненти):
 * геометрія такту, кольори, довгий тап, яку доріжку правити, слова.
 */
import { useRef, type PointerEvent } from "react";
import * as Y from "yjs";
import { allLanes, barRhythm, isStaffKind, songLanes, TICKS, type LaneDef, type LaneKind, type StaffKind } from "../../model";

/** Такт: поле назв ліній ліворуч; час — від нього до правого краю, клітинка 1/32 — від риски до риски. */
export const GUT = 18;

/** Лівий край часу `t` (від початку такту) серед `ticks` тіків такту — `calc` від ширини такту. */
export const x = (t: number, ticks: number, plus = 0) => `calc(${GUT + plus}px + (100% - ${GUT}px) * ${t / ticks})`;
/** Ширина проміжку `dt` тіків. */
export const w = (dt: number, ticks: number) => `calc((100% - ${GUT}px) * ${dt / ticks})`;
/** Середина клітинки 1/32, що починається на `t`, — там стоять знаки нот (лад, штиль, пауза). */
export const mid = (t: number, ticks: number, plus = 0) => x(t + GRID_STEP / 2, ticks, plus);
/** Голка програвання: іде крізь клітинку, на початку ноти — на її лівому краю. `--at` — частка такту (`showNeedle`). */
export const NEEDLE_LEFT = `calc(${GUT}px + (100% - ${GUT}px) * var(--at, 0))`;
/** Ширина такту: неповний останній — своєю часткою. */
export const barWidth = (ticks: number, perBar: number) => (ticks < perBar ? `calc(${GUT}px + (100% - ${GUT}px) * ${ticks / perBar})` : "100%");

export const PAPER = "#f8f5eb";
export const INK = "#292524";
/** Курсор — як на скріні Германа: помаранчевий стовпчик. */
export const CURSOR = "#f3b443";
/** Вибрана нота (струна табів) у курсорі — темніша. */
export const PICK = "#de8f14";
/** Тло клавіатури й рядка програвача (`Keypad`). */
export const PAD_BG = "#e4e6f3";
/** Кнопка ряду дій клавіатури. */
export const ACTION = "flex h-10 flex-1 touch-manipulation items-center justify-center rounded-lg text-stone-700 active:bg-black/10 disabled:opacity-35";
/** Кнопка рядка програвача. */
export const PLAY_BUTTON = "inline-flex h-9 w-9 shrink-0 touch-manipulation items-center justify-center rounded-lg text-stone-700 active:bg-black/10 disabled:opacity-35";
/** Виділений такт — блакитний. */
export const SELECTED = "rgba(59, 130, 246, 0.16)";
/**
 * Виділення — суцільною смугою від краю до краю екрана (Герман 2026-12-18):
 * тінь на всю ширину, обрізана по висоті такту. Тінь не гортається вбік, на
 * відміну від широкого елемента.
 */
const bleed = (color: string) => ({ background: color, boxShadow: `0 0 0 100vmax ${color}`, clipPath: "inset(0 -100vmax)" }) as const;
export const SELECTED_BLEED = bleed(SELECTED);
/** Такт, чий акорд підсвічено в Аркуші (`SONG-205`), — тим самим кольором, що й акорд, лише блідіше. */
export const NOW_BLEED = bleed("rgba(243, 180, 67, 0.28)");
/**
 * Тривалість ноти табів — легкий фон на її струні в кожній клітинці, де вона
 * звучить (Герман 2026-12-18). Прозорий: крізь нього видно сітку й струну.
 */
export const SOUND = "rgba(41, 37, 36, 0.11)";
/** Сітка такту (`SONG-154`): бліді лінії 1/32 і фон кожної другої долі (непрозорий — ним же підкладки ладів). */
export const GRID_LINE = "rgba(120, 113, 108, 0.14)";
export const SHADE = "#efe9da";
/** Порожня клітинка сітки кроків (`SONG-156`, `SONG-209`) і така ж у кожній другій долі. */
export const CELL = "#ebe5d6";
export const CELL_SHADE = "#ddd4bf";
/** Крок ліній сітки — 1/32. */
export const GRID_STEP = TICKS / 32;

/** Тоновані частини такту з `ticks` тіків — кожна друга доля `beat` (друга, четверта…), неповна — до кінця такту. */
export function shadedParts(ticks: number, beat: number) {
  const out: { from: number; to: number }[] = [];
  for (let from = beat; from < ticks; from += 2 * beat) out.push({ from, to: Math.min(from + beat, ticks) });
  return out;
}
/** Чи час `t` такту в тонованій долі. */
export const inShade = (t: number, beat: number) => Math.floor(t / beat) % 2 === 1;

/** Тап у межах стількох px від знака — це його колонка. */
export const HIT_PX = 13;
/** Довгий тап — стільки мс без руху (рух далі за `SLOP_PX` — це прокрутка). */
const LONG_MS = 450;
const SLOP_PX = 8;

/**
 * Довгий тап — `onLong` (виділити такт, `SONG-147`, чи склад, `SONG-215`; дістає
 * те, на чому тапнули); рух далі за 8 px — прокрутка, не тап. `fired()` у звичайному кліку каже, що це був довгий тап
 * (і забуває його): тоді клік нічого не робить.
 */
export function useLongPress(onLong: ((target: Element) => void) | undefined) {
  const press = useRef<{ x: number; y: number; timer: number; fired: boolean } | null>(null);
  const cancel = () => {
    if (press.current && !press.current.fired) {
      clearTimeout(press.current.timer);
      press.current = null;
    }
  };
  return {
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
        if (!onLong || e.button !== 0) return;
        if (press.current && !press.current.fired) clearTimeout(press.current.timer);
        const target = e.target as Element;
        const p = { x: e.clientX, y: e.clientY, timer: 0, fired: false };
        p.timer = window.setTimeout(() => {
          p.fired = true;
          onLong(target);
          if ("vibrate" in navigator) navigator.vibrate(12);
        }, LONG_MS);
        press.current = p;
      },
      onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
        const p = press.current;
        if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP_PX) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onContextMenu: (e: { preventDefault: () => void }) => onLong && e.preventDefault(),
    },
    fired: () => {
      if (!press.current?.fired) return false;
      press.current = null;
      return true;
    },
  };
}

/** Де писати «3» чи «5»: під групою (над нею), у якій усі — одна тріоль чи квінтоль, чи біля окремої такої ноти. */
export function tupletMarks(notes: ReturnType<typeof barRhythm>["notes"], groups: number[][]) {
  const inGroup = new Set(groups.flat());
  return [
    ...groups.filter((g) => notes[g[0]].tuplet && g.every((i) => notes[i].tuplet === notes[g[0]].tuplet)).map((g) => ({ from: notes[g[0]].time, to: notes[g[g.length - 1]].time, n: notes[g[0]].tuplet })),
    ...notes.filter((n, i) => n.tuplet && !n.rest && !inGroup.has(i)).map((n) => ({ from: n.time, to: n.time, n: n.tuplet })),
  ];
}

/** Види доріжок, що мають свій редактор: таби (`SONG-135`), кахон (`SONG-155`), гітара (`SONG-208`), вокал (`SONG-179`). */
export type EditorKind = StaffKind | "vocal";
export const hasOwnEditor = (kind: LaneKind): kind is EditorKind => isStaffKind(kind) || kind === "vocal";

/**
 * Яку доріжку правити в редакторі доріжки (`SONG-136`, `SONG-155`): вибрану
 * (`chosen`), а її прибрали чи не вибрано — першу того ж виду. Вид — вибраної
 * доріжки (і прибраної теж); нічого не вибрано — таби, як до 2.15. Доріжки цього
 * виду немає — `lane` порожня: перша нота її додасть.
 */
export function editedLane(doc: Y.Doc, chosen: string | null): { lane: LaneDef | null; kind: EditorKind } {
  const picked = chosen ? allLanes(doc).find((l) => l.id === chosen) : undefined;
  const kind: EditorKind = picked && hasOwnEditor(picked.kind) ? picked.kind : "tab";
  const same = songLanes(doc).filter((l) => l.kind === kind);
  return { lane: same.find((l) => l.id === chosen) ?? same[0] ?? null, kind };
}

/** «1 такт», «3 такти», «5 тактів». */
export function barsWord(n: number) {
  const [d, h] = [n % 10, n % 100];
  return `${n} ${d === 1 && h !== 11 ? "такт" : d >= 2 && d <= 4 && (h < 12 || h > 14) ? "такти" : "тактів"}`;
}
