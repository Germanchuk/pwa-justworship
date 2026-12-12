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
 * **Прийоми** ноти (бенд, реліз, вібрато, P.M., слайди) і **повтори** такту —
 * теж окремими картами слота (ADR-0016), створюються, коли знадобились:
 *
 *     effects: Y.Map  «такт.тік/струна» → «bend,vibrato» (прийоми через кому)
 *     repeats: Y.Map  «такт» (з 1, у рядку) → «start», «end» чи «start,end»
 *
 * **Квінтоль** шістнадцятих — п'ять нот на чверть (96 тіків). Сітка `TICKS` на
 * 5 не ділиться, тож ноти квінтолі стоять на найближчих тіках — 0, 19, 38, 58,
 * 77 від початку чверті (тривалості 19 і 20), а показуються квінтоллю за
 * тривалістю (`noteShape`).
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

/** Прийоми ноти — порядок і є порядком запису. */
export const TAB_EFFECTS = ["bend", "release", "vibrato", "pm", "slide-up", "slide-down"] as const;
export type TabEffect = (typeof TAB_EFFECTS)[number];

export type TabNote = { key: string; string: number; fret: string; length?: number; effects?: TabEffect[] };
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
  const effects = slot.get("effects");
  const effectsOf = (key: string) => (effects instanceof Y.Map ? parseEffects(effects.get(key)) : undefined);
  const byTime = new Map<number, TabColumn>();
  for (const c of timedCells("tab", slot, timeSignature)) {
    const time = Math.round(c.time);
    if (time < 0 || time >= lineTicks || c.string < 1 || c.string > 6) continue;
    const key = tabKey(perBar, time, c.string - 1);
    const note: TabNote = { key, string: c.string - 1, fret: c.value, length: lengthOf(key), effects: effectsOf(key) };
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
/** Карта слота `name`; немає — створюється (у слотах до неї вона не народжувалась). */
function mapOf<T>(slot: Y.Map<unknown>, name: "lengths" | "effects" | "repeats"): Y.Map<T> {
  let map = slot.get(name);
  if (!(map instanceof Y.Map)) {
    map = new Y.Map<T>();
    slot.set(name, map);
  }
  return map as Y.Map<T>;
}
const lengthsOf = (slot: Y.Map<unknown>) => mapOf<number>(slot, "lengths");
/** Стерти з карти `name` ключі, якщо вона є. */
const dropKeys = (slot: Y.Map<unknown>, name: "lengths" | "effects", keys: string[]) => {
  const map = slot.get(name);
  if (map instanceof Y.Map) keys.forEach((key) => map.delete(key));
};

/** Прийоми з запису «bend,vibrato»; невідомі — геть; порожньо — `undefined`. */
function parseEffects(value: unknown): TabEffect[] | undefined {
  if (typeof value !== "string") return undefined;
  const list = TAB_EFFECTS.filter((e) => value.split(",").includes(e));
  return list.length ? list : undefined;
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
    dropKeys(slot, "lengths", [key]);
    dropKeys(slot, "effects", [key]);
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
  dropKeys(slot, "lengths", keys);
  dropKeys(slot, "effects", keys);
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
  const to = Math.min(isQuint(own) ? quintNext(pos, perBar) : pos + own, next, barEnd);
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
  return Math.max(prev, isQuint(dur) ? quintPrev(pos, perBar) : pos - dur, barStart);
}

/** Тривалість «1/16 квінтоль» на клавіатурі; записані ноти квінтолі — 19 чи 20 тіків. */
export const QUINT = 19;
const QUINT_SPAN = 96;
const quintPoint = (i: number) => Math.round((i * QUINT_SPAN) / 5);
export const isQuint = (ticks: number) => ticks === 19 || ticks === 20;
/** Тривалість ноти, записаної вибраною `dur`, — як на клавіатурі (квінтоль 19 чи 20 — `QUINT`). */
export const tabDurOf = (ticks: number) => (isQuint(ticks) ? QUINT : ticks);
/** Початок чверті (від початку такту), у якій тік `pos`. */
const quintStart = (pos: number, perBar: number) => {
  const bar = Math.floor(pos / perBar) * perBar;
  return bar + Math.floor((pos - bar) / QUINT_SPAN) * QUINT_SPAN;
};
/** Наступна нота квінтолі після `pos`. */
function quintNext(pos: number, perBar: number) {
  const g = quintStart(pos, perBar);
  const i = [0, 1, 2, 3, 4].filter((k) => quintPoint(k) <= pos - g).length;
  return g + quintPoint(i);
}
/** Попередня нота квінтолі перед `pos`. */
function quintPrev(pos: number, perBar: number) {
  const g = quintStart(pos, perBar);
  if (pos === g) return pos - (QUINT_SPAN - quintPoint(4));
  return g + quintPoint([1, 2, 3, 4, 5].filter((k) => quintPoint(k) < pos - g).length);
}

/** Скільки тіків писати ноті в `pos` вибраною тривалістю `dur`: квінтоль — до наступної її ноти. */
export const tabLengthAt = (dur: number, pos: number, perBar: number) => (isQuint(dur) ? quintNext(pos, perBar) - pos : dur);

/** Тап по такту повз ноти → курсор: найближча ліворуч межа тривалості `dur` від початку такту (`time` — від нього ж). */
export function tabSnap(time: number, dur: number, barTicks: number) {
  const t = Math.min(Math.max(0, time), barTicks - 1);
  if (!isQuint(dur)) return Math.floor(t / dur) * dur;
  const g = Math.floor(t / QUINT_SPAN) * QUINT_SPAN;
  return g + quintPoint([1, 2, 3, 4].filter((k) => quintPoint(k) <= t - g).length);
}

/** Тривалості нот: ціла — 384, половинна — 192, … 1/64 — 6. */
const BASES = [384, 192, 96, 48, 24, 12, 6] as const;

/**
 * Як записати тривалість `ticks` нотою: основа, з крапкою (×1.5), тріоль (×2/3,
 * `tuplet` 3) чи квінтоль шістнадцятих (19–20, `tuplet` 5); інша — найближча
 * коротша основа.
 */
export function noteShape(ticks: number): { base: number; dotted: boolean; tuplet: 0 | 3 | 5 } {
  if (isQuint(ticks)) return { base: 24, dotted: false, tuplet: 5 };
  for (const base of BASES) {
    if (ticks === base) return { base, dotted: false, tuplet: 0 };
    if (ticks === base * 1.5) return { base, dotted: true, tuplet: 0 };
    if (ticks * 1.5 === base) return { base, dotted: false, tuplet: 3 };
  }
  return { base: BASES.find((b) => b <= ticks) ?? 6, dotted: false, tuplet: 0 };
}

/** Ребер (прапорців) у ноти основи `base`: восьма — 1, шістнадцята — 2…; чверть і довше — 0. */
export const beamsOf = (base: number) => (base >= 96 ? 0 : Math.round(Math.log2(96 / base)));

/** Нота такту на екрані: `time` — від початку такту, `shown` — як довго звучить на екрані. */
export type RhythmNote = { time: number; shown: number; base: number; dotted: boolean; tuplet: 0 | 3 | 5; beams: number };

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

/**
 * Прийом `effect` вибраній ноті (`SONG-144`): є — знімається, немає —
 * ставиться; слайд угору й униз — один замість другого. Ноти немає — нічого.
 * Викликати в транзакції.
 */
export function toggleTabEffect(slot: Y.Map<unknown>, timeSignature: string, time: number, string: number, effect: TabEffect) {
  const key = tabKey(tabBarTicks(timeSignature), time, string);
  if (!cellsOf(slot).has(key)) return;
  const effects = mapOf<string>(slot, "effects");
  const now = parseEffects(effects.get(key)) ?? [];
  const slides: TabEffect[] = ["slide-up", "slide-down"];
  const next = now.includes(effect) ? now.filter((e) => e !== effect) : [...now.filter((e) => !(slides.includes(effect) && slides.includes(e))), effect];
  const value = TAB_EFFECTS.filter((e) => next.includes(e)).join(",");
  if (value) effects.set(key, value);
  else effects.delete(key);
}

/** Повтори тактів рядка: такт (з 0) → початок і кінець повтору (`SONG-145`). */
export function tabRepeats(slot: unknown): Map<number, { start: boolean; end: boolean }> {
  const out = new Map<number, { start: boolean; end: boolean }>();
  const repeats = slot instanceof Y.Map ? slot.get("repeats") : undefined;
  if (!(repeats instanceof Y.Map)) return out;
  repeats.forEach((value, bar) => {
    const sides = typeof value === "string" ? value.split(",") : [];
    const n = Number(bar) - 1;
    if (Number.isInteger(n) && n >= 0 && (sides.includes("start") || sides.includes("end"))) out.set(n, { start: sides.includes("start"), end: sides.includes("end") });
  });
  return out;
}

/** Початок чи кінець повтору в такті `bar` (з 0) рядка — поставити чи зняти. Викликати в транзакції. */
export function toggleTabRepeat(slot: Y.Map<unknown>, bar: number, side: "start" | "end") {
  const now = tabRepeats(slot).get(bar) ?? { start: false, end: false };
  const next = { ...now, [side]: !now[side] };
  const value = (["start", "end"] as const).filter((k) => next[k]).join(",");
  const repeats = mapOf<string>(slot, "repeats");
  if (value) repeats.set(String(bar + 1), value);
  else repeats.delete(String(bar + 1));
}

/** Скопійований такт: ноти з часом від початку такту. */
export type TabClip = { notes: { time: number; string: number; fret: string; length?: number; effects?: TabEffect[] }[] };

/** Ноти слота в межах `[from, to)` тіків рядка — для копіювання такту (`SONG-143`). */
export function readTabRange(slot: unknown, timeSignature: string, from: number, to: number): TabClip {
  const notes = tabColumns(slot, timeSignature, to)
    .filter((c) => c.time >= from)
    .flatMap((c) => c.notes.map(({ string, fret, length, effects }) => ({ time: c.time - from, string, fret, length, effects })));
  return { notes };
}

/** Стерти всі ноти слота в `[from, to)` — з тривалостями й прийомами. Викликати в транзакції. */
export function clearTabRange(slot: Y.Map<unknown>, timeSignature: string, from: number, to: number) {
  const keys = tabColumns(slot, timeSignature, to)
    .filter((c) => c.time >= from)
    .flatMap((c) => c.notes.map((n) => n.key));
  keys.forEach((key) => cellsOf(slot).delete(key));
  dropKeys(slot, "lengths", keys);
  dropKeys(slot, "effects", keys);
}

/**
 * Скопійований такт `clip` у `[at, at + ticks)` замість того, що там було;
 * що не влазить (такт коротший) — відкидається. Слот — `tabSlotForWrite`.
 * Викликати в транзакції.
 */
export function writeTabRange(slot: Y.Map<unknown>, timeSignature: string, at: number, ticks: number, clip: TabClip) {
  const perBar = tabBarTicks(timeSignature);
  clearTabRange(slot, timeSignature, at, at + ticks);
  clip.notes
    .filter((n) => n.time < ticks)
    .forEach((n) => {
      const key = tabKey(perBar, at + n.time, n.string);
      cellsOf(slot).set(key, n.fret);
      if (n.length) lengthsOf(slot).set(key, n.length);
      if (n.effects?.length) mapOf<string>(slot, "effects").set(key, n.effects.join(","));
    });
}
