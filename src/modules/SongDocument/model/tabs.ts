/**
 * Таби з тривалістю — модель редактора для Акіма (`SONG-135`–`SONG-142`,
 * ADR-0015).
 *
 * Нота табів, як і раніше, — клітинка доріжки табів «такт.тік/струна» → лад
 * (`cells.ts`, сітка запису `TICKS`). **Тривалість** ноти — окремою картою
 * слота `lengths` під тим самим ключем, у тіках `TICKS` (1/4 — 96):
 *
 *   слот табів: Y.Map { cells, grid, notes, lengths? }
 *     lengths: Y.Map  «такт.тік/струна» → тіки
 *
 * Нота без тривалості (поставлена в смузі чи до 2026-12-12) — ваншот: на
 * екрані вона триває до наступної ноти чи кінця такту. Тривалість без ноти
 * (ноту стерла смуга, що про `lengths` не знає) нічого не значить.
 *
 * **Колонка** — усі ноти на одному тіку такту (акорд). Тривалість у неї одна:
 * редактор ставить її всім нотам колонки.
 *
 * Час тут — тіки `TICKS` від початку рядка пісні (як у позначок, `cellSpan`),
 * такт — `perBar` тіків (`scaleOf("tab", …).ticks`), останній такт рядка буває
 * коротший.
 */
import * as Y from "yjs";
import { gridOf, scaleOf, staleGrid, stepsPerBeat, TICKS, timedCells, upgradeGrid } from "./cells";
import { newSlot } from "./lanes";
import type { Line } from "./song";

/** Тіків у такті табів розміру `timeSignature` — і ключів клітинок, і показу. */
export const tabBarTicks = (timeSignature: string) => scaleOf("tab", timeSignature).ticks;
/** Тіків у долі — межа групи нот під одним ребром (`4/4` — чверть, `6/8` — три вісімки). */
export const tabBeatTicks = (timeSignature: string) => (stepsPerBeat(timeSignature) * TICKS) / 16;

/** Ключ клітинки ноти: тік `time` від початку рядка, струна `string` (з 0, e — 0). */
export const tabKey = (perBar: number, time: number, string: number) => `${Math.floor(time / perBar) + 1}.${(time % perBar) + 1}/${string + 1}`;

export type TabNote = { key: string; string: number; fret: string; length?: number };
/** Колонка: `time` — від початку рядка; `length` — записана тривалість (найдовша з нот колонки). */
export type TabColumn = { time: number; notes: TabNote[]; length?: number };

/**
 * Ноти слота колонками за часом — лише ті, що в межах рядка (`lineTicks`):
 * за кінцем рядка записане сховане, а не стерте (`SONG-93`).
 */
export function tabColumns(slot: unknown, timeSignature: string, lineTicks: number): TabColumn[] {
  if (!(slot instanceof Y.Map) || !(slot.get("cells") instanceof Y.Map)) return [];
  const perBar = tabBarTicks(timeSignature);
  const lengths = slot.get("lengths");
  const lengthOf = (key: string) => {
    const v = lengths instanceof Y.Map ? lengths.get(key) : undefined;
    return typeof v === "number" && v > 0 ? v : undefined;
  };
  const byTime = new Map<number, TabColumn>();
  for (const c of timedCells("tab", slot, timeSignature)) {
    const time = Math.round(c.time);
    if (time < 0 || time >= lineTicks || c.string < 1 || c.string > 6) continue;
    const key = tabKey(perBar, time, c.string - 1);
    const note: TabNote = { key, string: c.string - 1, fret: c.value, length: lengthOf(key) };
    const col = byTime.get(time) ?? { time, notes: [] };
    col.notes.push(note);
    if (note.length) col.length = Math.max(col.length ?? 0, note.length);
    byTime.set(time, col);
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

/**
 * Слот доріжки табів `lane` у рядку, готовий до запису: немає — створюється
 * (рядок народився одночасно з доріжкою), на старій сітці — перераховується.
 * Викликати в транзакції.
 */
export function tabSlotForWrite(line: Line, lane: string): Y.Map<unknown> {
  let slot = line.get(lane);
  if (!(slot instanceof Y.Map) || !(slot.get("cells") instanceof Y.Map)) {
    slot = newSlot("tab");
    line.set(lane, slot);
  }
  const s = slot as Y.Map<unknown>;
  if (staleGrid(s, "tab")) upgradeGrid(s, "tab");
  return s;
}

const cellsOf = (slot: Y.Map<unknown>) => slot.get("cells") as Y.Map<string>;
function lengthsOf(slot: Y.Map<unknown>): Y.Map<number> {
  let lengths = slot.get("lengths");
  if (!(lengths instanceof Y.Map)) {
    lengths = new Y.Map<number>();
    slot.set("lengths", lengths);
  }
  return lengths as Y.Map<number>;
}

/** Ключі нот колонки на тіку `time` (усі струни, де щось є). */
const columnKeys = (slot: Y.Map<unknown>, perBar: number, time: number) =>
  [0, 1, 2, 3, 4, 5].map((s) => tabKey(perBar, time, s)).filter((key) => cellsOf(slot).has(key));

/**
 * Лад `fret` на струну `string` у колонку `time` тривалістю `length` (тіки):
 * тривалість стає тривалістю всієї колонки. Той самий лад на тій самій
 * струні — стерти ноту (тап ще раз). Слот — `tabSlotForWrite`, на сітці
 * `TICKS`. Викликати в транзакції.
 */
export function tapTabFret(slot: Y.Map<unknown>, timeSignature: string, time: number, string: number, fret: string, length: number) {
  if (gridOf("tab") !== Number(slot.get("grid"))) throw new Error("tabs: слот не на сітці запису");
  const perBar = tabBarTicks(timeSignature);
  const key = tabKey(perBar, time, string);
  const cells = cellsOf(slot);
  if (cells.get(key) === fret) {
    cells.delete(key);
    if (slot.get("lengths") instanceof Y.Map) lengthsOf(slot).delete(key);
    return;
  }
  cells.set(key, fret);
  const lengths = lengthsOf(slot);
  columnKeys(slot, perBar, time).forEach((k) => lengths.set(k, length));
}

/** Стерти колонку `time` — усі струни. Викликати в транзакції. */
export function clearTabColumn(slot: Y.Map<unknown>, timeSignature: string, time: number) {
  const perBar = tabBarTicks(timeSignature);
  const keys = columnKeys(slot, perBar, time);
  keys.forEach((key) => cellsOf(slot).delete(key));
  if (slot.get("lengths") instanceof Y.Map) keys.forEach((key) => lengthsOf(slot).delete(key));
}

/** Тривалість колонки `time` — усім її нотам; порожня колонка — нічого. Викликати в транзакції. */
export function setTabColumnLength(slot: Y.Map<unknown>, timeSignature: string, time: number, length: number) {
  const keys = columnKeys(slot, tabBarTicks(timeSignature), time);
  if (!keys.length) return;
  const lengths = lengthsOf(slot);
  keys.forEach((key) => lengths.set(key, length));
}

/**
 * Курсор → вправо (`SONG-139`): на тривалість колонки під курсором (порожньо —
 * на вибрану `dur`), але не далі за наступну ноту й кінець такту. `null` —
 * за кінцем рядка: далі — початок наступного рядка з тактами.
 */
export function tabStepRight(columns: readonly TabColumn[], pos: number, dur: number, perBar: number, lineTicks: number): number | null {
  const own = columns.find((c) => c.time === pos)?.length ?? dur;
  const next = columns.find((c) => c.time > pos)?.time ?? Infinity;
  const barEnd = Math.min((Math.floor(pos / perBar) + 1) * perBar, lineTicks);
  const to = Math.min(pos + own, next, barEnd);
  return to >= lineTicks ? null : to;
}

/**
 * Курсор ← вліво: на вибрану `dur` назад, але не далі за попередню ноту й
 * початок такту (з початку такту — у попередній такт). `null` — з початку
 * рядка: далі — кінець попереднього рядка з тактами (`tabStepLeft(…, lineTicks, …)`).
 */
export function tabStepLeft(columns: readonly TabColumn[], pos: number, dur: number, perBar: number): number | null {
  if (pos <= 0) return null;
  const barStart = pos % perBar === 0 ? pos - perBar : Math.floor(pos / perBar) * perBar;
  const prev = [...columns].reverse().find((c) => c.time < pos)?.time ?? -Infinity;
  return Math.max(prev, pos - dur, barStart);
}

/** Тривалості нот: ціла — 384, половинна — 192, … 1/64 — 6. */
const BASES = [384, 192, 96, 48, 24, 12, 6] as const;

/** Як записати тривалість `ticks` нотою: основа, з крапкою (×1.5) чи тріоль (×2/3); інша — найближча коротша основа. */
export function noteShape(ticks: number): { base: number; dotted: boolean; triplet: boolean } {
  for (const base of BASES) {
    if (ticks === base) return { base, dotted: false, triplet: false };
    if (ticks === base * 1.5) return { base, dotted: true, triplet: false };
    if (ticks * 1.5 === base) return { base, dotted: false, triplet: true };
  }
  return { base: BASES.find((b) => b <= ticks) ?? 6, dotted: false, triplet: false };
}

/** Ребер (прапорців) у ноти основи `base`: восьма — 1, шістнадцята — 2…; чверть і довше — 0. */
export const beamsOf = (base: number) => (base >= 96 ? 0 : Math.round(Math.log2(96 / base)));

/** Нота такту на екрані: `time` — від початку такту, `shown` — як довго звучить на екрані. */
export type RhythmNote = { time: number; shown: number; base: number; dotted: boolean; triplet: boolean; beams: number };

/**
 * Ритм такту під станом (`SONG-138`): кожна колонка звучить свою тривалість,
 * але не довше, ніж до наступної колонки чи кінця такту; без тривалості — саме
 * до них. Групи — ноти з ребрами в межах однієї долі (`beat`), під одним ребром.
 */
export function barRhythm(columns: readonly { time: number; length?: number }[], barTicks: number, beat: number) {
  const notes: RhythmNote[] = columns.map((c, i) => {
    const gap = (columns[i + 1]?.time ?? barTicks) - c.time;
    const shown = Math.max(1, Math.min(c.length ?? gap, gap));
    const shape = noteShape(shown);
    return { time: c.time, shown, ...shape, beams: beamsOf(shape.base) };
  });
  const groups: number[][] = [];
  notes.forEach((n, i) => {
    const last = groups[groups.length - 1];
    const prev = notes[i - 1];
    if (n.beams > 0 && last && prev && prev.beams > 0 && last[last.length - 1] === i - 1 && Math.floor(prev.time / beat) === Math.floor(n.time / beat)) last.push(i);
    else if (n.beams > 0) groups.push([i]);
  });
  return { notes, groups };
}
