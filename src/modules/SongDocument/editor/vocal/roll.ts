/**
 * Геометрія піаніно-ролу вокалу (`SONG-180`). Місце складу — CSS: час — часткою
 * ширини такту, висота — рядком вікна. Розміри стоять змінними на всьому ролі,
 * тож ні ширша сітка, ні інше вікно висот тактів не перемальовують:
 *
 *   --step  ширина 1/16, px                 --hi    найвища нота вікна
 *   --grid  ширина клітинки — вибраного кроку
 *   --rows  скільки рядків (півтонів)       --row   висота рядка — частка поля нот
 *   --keys  тло поля нот: рядки чорних клавіш, тоніка, межі рядків
 *
 * Ширину задає 1/16, а не такт, і вона парна: кожна лінія сітки, до 1/32,
 * стоїть на цілому пікселі.
 */
import type { CSSProperties } from "react";
import { deviceChoice } from "#utils/deviceFlag";
import { isBlackKey, rowsOf, type PitchWindow } from "./pitch";

/** Піаніно зліва: не гортається. */
export const KEYS_PX = 36;
/** Над нотами: назва частини, номер такту, акорди. */
export const SECTION_PX = 16;
export const NUMBER_PX = 11;
export const HEAD_PX = SECTION_PX + NUMBER_PX + 19;
/** Рядок ритму — складів, яким ноти ще не вибрали: під висотами (`SONG-201`). */
export const RHYTHM_PX = 24;
/** Зручна висота рядка: вищий вигляд показує більше рядків, а не вищі (`rowsIn`). Нижчого за `min` не розрізнити — рол гортається. */
const ROW = { min: 8, good: 28 };
/** Склад не нижчий за свій текст, хоч би який низький рядок. */
export const BLOCK_PX = 15;

/** Скільки тіків у 1/16. */
const STEP = 24;
/** Ширина 1/16, px, — на пристрої: телефон і широкий екран хочуть різного. */
export const STEP_SIZES = [10, 16, 26] as const;
export const stepSize = deviceChoice("vocal-step-px", STEP_SIZES, 16);
/** Ширина проміжку в `ticks` тіків. */
export const widthOf = (ticks: number) => `calc(var(--step) * ${ticks / STEP})`;
/** Скільки рядків зручної висоти вміщає вигляд заввишки `height`. */
export const rowsIn = (height: number) => Math.floor((height - HEAD_PX - RHYTHM_PX) / ROW.good);

const pct = (part: number) => `${part * 100}%`;

/** Де в такті з `ticks` тіків стоїть проміжок `from`–`to`. */
export const across = (from: number, to: number, ticks: number): CSSProperties => ({ left: pct(from / ticks), width: pct((to - from) / ticks) });
/** На якій висоті поля нот стоїть склад: посередині рядка своєї ноти. */
export const atPitch = (midi: number): CSSProperties => {
  const height = `max(var(--row), ${BLOCK_PX}px)`;
  return { top: `calc((var(--hi) - ${midi} + 0.5) * var(--row) - ${height} / 2)`, height };
};
/** Склад без ноти — у рядку ритму. */
export const IN_RHYTHM: CSSProperties = { top: 2, bottom: 2 };

const LINE = "rgba(120, 113, 108, 0.13)";
const BEAT = "rgba(120, 113, 108, 0.3)";
const EVEN_BEAT = "rgba(120, 95, 50, 0.055)";
const BLACK = "rgba(120, 95, 50, 0.1)";
const TONIC = "rgba(30, 58, 138, 0.1)";

/** Лінії через кожну `width`: перша — на початку такту. */
const lines = (color: string, width: string) => `repeating-linear-gradient(to right, ${color} 0 1px, transparent 1px ${width})`;

/** Тло такту: вибраний крок, долі, кожна друга доля темніша; під ними — `under`: рядки поля нот (`--keys`) чи рівний колір. */
export const gridOf = (beat: number, under = "var(--keys)") =>
  [lines(BEAT, widthOf(beat)), lines(LINE, "var(--grid)"), `repeating-linear-gradient(to right, transparent 0 ${widthOf(beat)}, ${EVEN_BEAT} ${widthOf(beat)} ${widthOf(2 * beat)})`, under].join(", ");

/** Рядки вікна згори вниз; `tonic` — тоніка пісні: її рядок тонований в усіх октавах. */
function keysBackground(range: PitchWindow, tonic: number): string {
  const rows = rowsOf(range);
  const stripes = Array.from({ length: rows }, (_, i) => {
    const midi = range.hi - i;
    const color = midi % 12 === tonic % 12 ? TONIC : isBlackKey(midi) ? BLACK : "transparent";
    return `${color} ${pct(i / rows)} ${pct((i + 1) / rows)}`;
  });
  return `repeating-linear-gradient(to bottom, ${LINE} 0 1px, transparent 1px ${pct(1 / rows)}), linear-gradient(to bottom, ${stripes.join(", ")})`;
}

/** Стиль усього ролу: змінні й висота — на весь вигляд. */
export function rollStyle(range: PitchWindow, tonic: number, step: number, grid: number): CSSProperties {
  const rows = rowsOf(range);
  return {
    height: `max(${rows * ROW.min + HEAD_PX + RHYTHM_PX}px, 100%)`,
    "--step": `${step}px`,
    "--grid": widthOf(grid),
    "--hi": range.hi,
    "--rows": rows,
    "--row": "calc(100% / var(--rows))",
    "--keys": keysBackground(range, tonic),
  } as CSSProperties;
}
