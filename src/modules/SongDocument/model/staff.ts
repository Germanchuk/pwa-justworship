/**
 * Доріжка на нотному стані — модель редакторів доріжок: табів (редактор для
 * Акіма, `SONG-135`–`SONG-150`, ADR-0015–0017), ударних (`SONG-155`–…,
 * ADR-0018) і гітари (`SONG-208`–…, ADR-0047). Дані в усіх однакові, різниться
 * лише, що значить лінія й значення клітинки: у табів лінія — струна, значення
 * — лад; в ударних лінія — удар набору (кахон: бочка, робочий, хет, два томи),
 * у гітари — щипок струни чи удар по всіх (`GUITAR_ROWS`), значення — «o».
 *
 * Нота — клітинка доріжки «такт.тік/лінія» → значення (`cells.ts`, сітка
 * запису `TICKS`). **Тривалість** ноти — окремою картою слота `lengths` під тим
 * самим ключем, у тіках `TICKS` (1/4 — 96):
 *
 *   слот: Y.Map { cells, grid, notes, lengths?, effects?, repeats?, rests? }
 *     lengths: Y.Map  «такт.тік/лінія» → тіки
 *
 * Нота без тривалості (поставлена в смузі) — ваншот: на екрані вона триває до
 * наступної ноти чи кінця такту. Удари ударних і гітари тривалості не мають зовсім
 * (`toggleHit`, ADR-0019). Тривалість без ноти (ноту стерла смуга, що про
 * `lengths` не знає) нічого не значить.
 *
 * **Колонка** — усі ноти на одному тіку такту (акорд, удари разом). Тривалість у
 * неї одна: редактор ставить її всім нотам колонки.
 *
 * **Прийоми** ноти (поки лише табів: бенд, реліз, вібрато, P.M., слайди) і
 * **повтори** такту — теж окремими картами слота (ADR-0016), створюються, коли
 * знадобились:
 *
 *     effects: Y.Map  «такт.тік/лінія» → «bend,vibrato» (прийоми через кому)
 *     repeats: Y.Map  «такт» (з 1, серед тих, що починаються в рядку) → «start», «end» чи «start,end»
 *
 * **Паузи** — явні, з тривалістю, як ноти (`SONG-149`): карта `rests`
 * (ADR-0017) під ключем колонки «такт.тік», без лінії. Колонка — або ноти, або
 * пауза; є в ній ноти — паузи немає. Незаписане місце в такті лишається
 * порожнім, без пауз (Герман 2026-12-13: так гнучкіше писати).
 *
 *     rests: Y.Map  «такт.тік» → тіки
 *
 * **Квінтоль** шістнадцятих — п'ять нот на чверть (96 тіків). Сітка `TICKS` на
 * 5 не ділиться, тож ноти квінтолі стоять на найближчих тіках — 0, 19, 38, 58,
 * 77 від початку чверті (тривалості 19 і 20), а показуються квінтоллю за
 * тривалістю (`noteShape`).
 *
 * Час тут — тіки `TICKS` від початку рядка пісні (як у позначок, `cellSpan`),
 * такт — `perBar` тіків (`staffBarTicks`), останній такт рядка буває коротший.
 */
import * as Y from "yjs";
import { isStroke, rowsOf, scaleOf, staleCajon, staleGrid, stepsPerBeat, TICKS, timedCells, upgradeCajon, upgradeGrid } from "./cells";
import type { LineBars } from "./bars";
import { allLanes, newSlot } from "./lanes";
import { readMeta } from "./meta";
import type { Line, Song } from "./song";

/** Доріжки редактора доріжок: таби — на нотному стані, кахон і гітара — сіткою кроків (ADR-0019, ADR-0047). */
export type StaffKind = "tab" | "cajon" | "guitar";
export const isStaffKind = (kind: string): kind is StaffKind => kind === "tab" || kind === "cajon" || kind === "guitar";

/** Тіків у такті розміру `timeSignature` — і ключів клітинок, і показу (сітка запису в табів і кахона одна). */
export const staffBarTicks = (timeSignature: string) => scaleOf("tab", timeSignature).ticks;
/** Тіків у долі — межа групи нот під одним ребром (`4/4` — чверть, `6/8` — три вісімки). */
export const staffBeatTicks = (timeSignature: string) => (stepsPerBeat(timeSignature) * TICKS) / 16;

/** Ключ колонки — і паузи: «такт.тік» (з 1) для тіку `time` від початку рядка. */
export const columnKey = (perBar: number, time: number) => `${Math.floor(time / perBar) + 1}.${(time % perBar) + 1}`;
/** Ключ клітинки ноти: тік `time` від початку рядка, лінія `line` (з 0: у табів e — 0, у кахона B — 0). */
export const noteKey = (perBar: number, time: number, line: number) => `${columnKey(perBar, time)}/${line + 1}`;
/** Тік від початку рядка за ключем колонки; чужий ключ — `null`. */
function columnTime(perBar: number, key: string) {
  const m = /^(\d+)\.(\d+)$/.exec(key);
  if (!m) return null;
  const [bar, tick] = [Number(m[1]), Number(m[2])];
  return bar >= 1 && tick >= 1 && tick <= perBar ? (bar - 1) * perBar + tick - 1 : null;
}

/** Прийоми ноти табів — порядок і є порядком запису. */
export const TAB_EFFECTS = ["bend", "release", "vibrato", "pm", "slide-up", "slide-down"] as const;
export type TabEffect = (typeof TAB_EFFECTS)[number];

/** Нота: `line` — лінія з 0 (струна, удар), `value` — що в клітинці (лад, «o»). */
export type StaffNote = { key: string; line: number; value: string; length?: number; effects?: TabEffect[] };
/**
 * Колонка: `time` — від початку рядка; `length` — записана тривалість (найдовша
 * з нот колонки); `rest` — пауза: нот немає, `length` — її тривалість.
 */
export type StaffColumn = { time: number; notes: StaffNote[]; length?: number; rest?: boolean };

/**
 * Ноти слота доріжки виду `kind` колонками за часом — лише ті, що в межах
 * рядка (`lineTicks`) і на лініях виду: за кінцем рядка записане сховане, а не
 * стерте (`SONG-93`).
 */
export function staffColumns(kind: StaffKind, slot: unknown, timeSignature: string, lineTicks: number): StaffColumn[] {
  if (!(slot instanceof Y.Map) || !(slot.get("cells") instanceof Y.Map)) return [];
  const perBar = staffBarTicks(timeSignature);
  const lines = rowsOf(kind).length;
  const lengths = slot.get("lengths");
  const lengthOf = (key: string) => {
    const v = lengths instanceof Y.Map ? lengths.get(key) : undefined;
    return typeof v === "number" && v > 0 ? v : undefined;
  };
  const effects = slot.get("effects");
  const effectsOf = (key: string) => (effects instanceof Y.Map ? parseEffects(effects.get(key)) : undefined);
  const byTime = new Map<number, StaffColumn>();
  for (const c of timedCells(kind, slot, timeSignature)) {
    const time = Math.round(c.time);
    if (time < 0 || time >= lineTicks || c.string < 1 || c.string > lines) continue;
    const key = noteKey(perBar, time, c.string - 1);
    const note: StaffNote = { key, line: c.string - 1, value: c.value, length: lengthOf(key), effects: effectsOf(key) };
    const col = byTime.get(time) ?? { time, notes: [] };
    col.notes.push(note);
    if (note.length) col.length = Math.max(col.length ?? 0, note.length);
    byTime.set(time, col);
  }
  const rests = slot.get("rests");
  if (rests instanceof Y.Map)
    rests.forEach((length, key) => {
      const time = columnTime(perBar, key);
      if (time === null || time >= lineTicks || byTime.has(time) || typeof length !== "number" || !(length > 0)) return;
      byTime.set(time, { time, notes: [], length, rest: true });
    });
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

/**
 * Слот доріжки `lane` виду `kind` у рядку, готовий до запису: немає —
 * створюється (рядок народився одночасно з доріжкою), на старій сітці чи (кахон)
 * однією лінією — перераховується, як лікар слотів. Викликати в транзакції.
 */
export function staffSlotForWrite(kind: StaffKind, line: Line, lane: string): Y.Map<unknown> {
  let slot = line.get(lane);
  if (!(slot instanceof Y.Map) || !(slot.get("cells") instanceof Y.Map)) {
    slot = newSlot(kind);
    line.set(lane, slot);
  }
  const s = slot as Y.Map<unknown>;
  if (kind === "cajon" && staleCajon(s)) upgradeCajon(s);
  if (staleGrid(s, kind)) upgradeGrid(s, kind);
  return s;
}

const cellsOf = (slot: Y.Map<unknown>) => slot.get("cells") as Y.Map<string>;
/** Карта слота `name`; немає — створюється (у слотах до неї вона не народжувалась). */
function mapOf<T>(slot: Y.Map<unknown>, name: "lengths" | "effects" | "repeats" | "rests"): Y.Map<T> {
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
/** Стерти ноти `keys` з тривалостями й прийомами. */
const dropNotes = (slot: Y.Map<unknown>, keys: string[]) => {
  keys.forEach((key) => cellsOf(slot).delete(key));
  dropKeys(slot, "lengths", keys);
  dropKeys(slot, "effects", keys);
};

/** Стерти паузу колонки `time`, якщо є. */
const dropRest = (slot: Y.Map<unknown>, perBar: number, time: number) => {
  const rests = slot.get("rests");
  if (rests instanceof Y.Map) rests.delete(columnKey(perBar, time));
};

/** Прийоми з запису «bend,vibrato»; невідомі — геть; порожньо — `undefined`. */
function parseEffects(value: unknown): TabEffect[] | undefined {
  if (typeof value !== "string") return undefined;
  const list = TAB_EFFECTS.filter((e) => value.split(",").includes(e));
  return list.length ? list : undefined;
}

/** Ключі нот колонки на тіку `time` (усі лінії, де щось є). */
function columnKeys(slot: Y.Map<unknown>, perBar: number, time: number) {
  const prefix = `${columnKey(perBar, time)}/`;
  return Array.from(cellsOf(slot).keys()).filter((key) => key.startsWith(prefix));
}

/**
 * Значення `value` (лад, удар «o») на лінію `line` у колонку `time` тривалістю
 * `length` (тіки): тривалість стає тривалістю всієї колонки, пауза колонки —
 * геть. Те саме значення на тій самій лінії — стерти ноту (тап ще раз). Слот —
 * `staffSlotForWrite`, на сітці `TICKS`. Викликати в транзакції.
 */
export function tapNote(slot: Y.Map<unknown>, timeSignature: string, time: number, line: number, value: string, length: number) {
  if (Number(slot.get("grid")) !== TICKS) throw new Error("staff: слот не на сітці запису");
  const perBar = staffBarTicks(timeSignature);
  const key = noteKey(perBar, time, line);
  const cells = cellsOf(slot);
  if (cells.get(key) === value) return dropNotes(slot, [key]);
  cells.set(key, value);
  dropRest(slot, perBar, time);
  const lengths = lengthsOf(slot);
  columnKeys(slot, perBar, time).forEach((k) => lengths.set(k, length));
}

/**
 * Удар ударних (`SONG-158`) чи гітари (`SONG-210`) на лінію `line` у клітинку `[time, time + step)`
 * сітки кроків: є в ній удар цієї лінії (хай і не на її початку — тріоль чи
 * інша сітка смуги) — стерти; немає — удар «o» на початок клітинки, без
 * тривалості: ударні — ваншоти. Пауза клітинки — геть. Правиця в гітариста
 * одна: у клітинці або удар по всіх струнах, або щипки, — нове змінює старе.
 * Слот — `staffSlotForWrite`. Викликати в транзакції.
 */
export function toggleHit(kind: StaffKind, slot: Y.Map<unknown>, timeSignature: string, time: number, line: number, step: number) {
  if (Number(slot.get("grid")) !== TICKS) throw new Error("staff: слот не на сітці запису");
  const perBar = staffBarTicks(timeSignature);
  const inCell = staffColumns(kind, slot, timeSignature, time + step).filter((c) => c.time >= time);
  const there = inCell.flatMap((c) => c.notes.filter((n) => n.line === line).map((n) => n.key));
  if (there.length) return dropNotes(slot, there);
  if (kind === "guitar") dropNotes(slot, inCell.flatMap((c) => c.notes.filter((n) => isStroke(line) || isStroke(n.line)).map((n) => n.key)));
  cellsOf(slot).set(noteKey(perBar, time, line), "o");
  inCell.forEach((c) => dropRest(slot, perBar, c.time));
}

/** Стерти колонку `time` — усі лінії чи паузу. Викликати в транзакції. */
export function clearColumn(slot: Y.Map<unknown>, timeSignature: string, time: number) {
  const perBar = staffBarTicks(timeSignature);
  dropNotes(slot, columnKeys(slot, perBar, time));
  dropRest(slot, perBar, time);
}

/**
 * Явна пауза тривалістю `length` у колонку `time` (`SONG-149`): ноти колонки
 * стираються з тривалостями й прийомами. Слот — `staffSlotForWrite`. Викликати
 * в транзакції.
 */
export function writeRest(slot: Y.Map<unknown>, timeSignature: string, time: number, length: number) {
  const perBar = staffBarTicks(timeSignature);
  dropNotes(slot, columnKeys(slot, perBar, time));
  mapOf<number>(slot, "rests").set(columnKey(perBar, time), length);
}

/** Тривалість колонки `time` — усім її нотам чи паузі; порожня колонка — нічого. Викликати в транзакції. */
export function setColumnLength(slot: Y.Map<unknown>, timeSignature: string, time: number, length: number) {
  const perBar = staffBarTicks(timeSignature);
  const keys = columnKeys(slot, perBar, time);
  if (keys.length) {
    const lengths = lengthsOf(slot);
    return keys.forEach((key) => lengths.set(key, length));
  }
  const rests = slot.get("rests");
  if (rests instanceof Y.Map && rests.has(columnKey(perBar, time))) rests.set(columnKey(perBar, time), length);
}

/**
 * Курсор → вправо (`SONG-139`): на тривалість колонки під курсором (порожньо —
 * на вибрану `dur`), але не далі за наступну ноту й кінець такту. `null` —
 * за кінцем рядка: далі — початок наступного рядка з тактами.
 */
export function stepRight(columns: readonly StaffColumn[], pos: number, dur: number, perBar: number, lineTicks: number): number | null {
  const own = columns.find((c) => c.time === pos)?.length ?? dur;
  const next = columns.find((c) => c.time > pos)?.time ?? Infinity;
  const barEnd = Math.min((Math.floor(pos / perBar) + 1) * perBar, lineTicks);
  const to = Math.min(isQuint(own) ? quintNext(pos, perBar) : pos + own, next, barEnd);
  return to >= lineTicks ? null : to;
}

/**
 * Курсор ← вліво: на вибрану `dur` назад, але не далі за попередню ноту й
 * початок такту (з початку такту — у попередній такт). `null` — з початку
 * рядка: далі — кінець попереднього рядка з тактами (`stepLeft(…, lineTicks, …)`).
 */
export function stepLeft(columns: readonly StaffColumn[], pos: number, dur: number, perBar: number): number | null {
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
export const durOf = (ticks: number) => (isQuint(ticks) ? QUINT : ticks);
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
export const lengthAt = (dur: number, pos: number, perBar: number) => (isQuint(dur) ? quintNext(pos, perBar) - pos : dur);

/** Тап по такту повз ноти → курсор: найближча ліворуч межа тривалості `dur` від початку такту (`time` — від нього ж). */
export function snapTime(time: number, dur: number, barTicks: number) {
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

/** Нота такту на екрані: `time` — від початку такту, `shown` — як довго звучить на екрані; `rest` — пауза (без штиля й ребер). */
export type RhythmNote = { time: number; shown: number; base: number; dotted: boolean; tuplet: 0 | 3 | 5; beams: number; rest: boolean };

/**
 * Ритм такту (`SONG-138`): кожна колонка звучить свою тривалість, але не
 * довше, ніж до наступної колонки чи кінця такту; без тривалості — саме до
 * них. Групи — ноти з ребрами в межах однієї долі (`beat`), під одним ребром;
 * пауза групу рве.
 */
export function barRhythm(columns: readonly { time: number; length?: number; rest?: boolean }[], barTicks: number, beat: number) {
  const notes: RhythmNote[] = columns.map((c, i) => {
    const gap = (columns[i + 1]?.time ?? barTicks) - c.time;
    const shown = Math.max(1, Math.min(c.length ?? gap, gap));
    const shape = noteShape(shown);
    return { time: c.time, shown, ...shape, beams: c.rest ? 0 : beamsOf(shape.base), rest: !!c.rest };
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
 * Прийом `effect` вибраній ноті табів (`SONG-144`): є — знімається, немає —
 * ставиться; слайд угору й униз — один замість другого. Ноти немає — нічого.
 * Викликати в транзакції.
 */
export function toggleTabEffect(slot: Y.Map<unknown>, timeSignature: string, time: number, string: number, effect: TabEffect) {
  const key = noteKey(staffBarTicks(timeSignature), time, string);
  if (!cellsOf(slot).has(key)) return;
  const effects = mapOf<string>(slot, "effects");
  const now = parseEffects(effects.get(key)) ?? [];
  const slides: TabEffect[] = ["slide-up", "slide-down"];
  const next = now.includes(effect) ? now.filter((e) => e !== effect) : [...now.filter((e) => !(slides.includes(effect) && slides.includes(e))), effect];
  const value = TAB_EFFECTS.filter((e) => next.includes(e)).join(",");
  if (value) effects.set(key, value);
  else effects.delete(key);
}

/** Повтори тактів рядка: такт (з 0, серед тих, що в ньому починаються) → початок і кінець повтору (`SONG-145`). */
export function barRepeats(slot: unknown): Map<number, { start: boolean; end: boolean }> {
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
export function toggleRepeat(slot: Y.Map<unknown>, bar: number, side: "start" | "end") {
  const now = barRepeats(slot).get(bar) ?? { start: false, end: false };
  const next = { ...now, [side]: !now[side] };
  const value = (["start", "end"] as const).filter((k) => next[k]).join(",");
  const repeats = mapOf<string>(slot, "repeats");
  if (value) repeats.set(String(bar + 1), value);
  else repeats.delete(String(bar + 1));
}

/**
 * Скопійований такт (`SONG-143`, `SONG-148`): вид доріжки, скільки він тривав
 * і його ноти й паузи з часом від його початку. Вставляється лише в доріжку
 * того самого виду: лад на удар кахона не перекладеш.
 */
export type BarClip = {
  kind: StaffKind;
  ticks: number;
  notes: { time: number; line: number; value: string; length?: number; effects?: TabEffect[] }[];
  rests: { time: number; length: number }[];
};

/** Ноти й паузи слота в межах `[from, to)` тіків рядка — копія такту. */
export function readRange(kind: StaffKind, slot: unknown, timeSignature: string, from: number, to: number): BarClip {
  const columns = staffColumns(kind, slot, timeSignature, to).filter((c) => c.time >= from);
  return {
    kind,
    ticks: to - from,
    notes: columns.flatMap((c) => c.notes.map(({ line, value, length, effects }) => ({ time: c.time - from, line, value, length, effects }))),
    rests: columns.flatMap((c) => (c.rest && c.length ? [{ time: c.time - from, length: c.length }] : [])),
  };
}

/** Стерти все в `[from, to)` слота — ноти з тривалостями й прийомами, паузи. Викликати в транзакції. */
export function clearRange(kind: StaffKind, slot: Y.Map<unknown>, timeSignature: string, from: number, to: number) {
  const perBar = staffBarTicks(timeSignature);
  const columns = staffColumns(kind, slot, timeSignature, to).filter((c) => c.time >= from);
  dropNotes(
    slot,
    columns.flatMap((c) => c.notes.map((n) => n.key)),
  );
  columns.forEach((c) => dropRest(slot, perBar, c.time));
}

/**
 * Скопійований такт `clip` у `[at, at + ticks)` замість того, що там було;
 * що не влазить (такт коротший) — відкидається. Слот — `staffSlotForWrite`.
 * Викликати в транзакції.
 */
export function writeRange(slot: Y.Map<unknown>, timeSignature: string, at: number, ticks: number, clip: BarClip) {
  const perBar = staffBarTicks(timeSignature);
  clearRange(clip.kind, slot, timeSignature, at, at + ticks);
  clip.notes
    .filter((n) => n.time < ticks)
    .forEach((n) => {
      const key = noteKey(perBar, at + n.time, n.line);
      cellsOf(slot).set(key, n.value);
      if (n.length) lengthsOf(slot).set(key, n.length);
      if (n.effects?.length) mapOf<string>(slot, "effects").set(key, n.effects.join(","));
    });
  clip.rests.filter((r) => r.time < ticks).forEach((r) => mapOf<number>(slot, "rests").set(columnKey(perBar, at + r.time), r.length));
}

/** Шматок копії `[from, to)` з часом від його початку — такт, записаний у двох рядках, вставляється частинами. */
export function sliceClip(clip: BarClip, from: number, to: number): BarClip {
  const cut = <T extends { time: number }>(list: readonly T[]) => list.filter((n) => n.time >= from && n.time < to).map((n) => ({ ...n, time: n.time - from }));
  return { kind: clip.kind, ticks: to - from, notes: cut(clip.notes), rests: cut(clip.rests) };
}

/** Копії частин такту одна за одною — одна копія; обернене до `sliceClip`. */
export function joinClips(kind: StaffKind, clips: readonly BarClip[]): BarClip {
  const out: BarClip = { kind, ticks: 0, notes: [], rests: [] };
  for (const c of clips) {
    out.notes.push(...c.notes.map((n) => ({ ...n, time: n.time + out.ticks })));
    out.rests.push(...c.rests.map((r) => ({ ...r, time: r.time + out.ticks })));
    out.ticks += c.ticks;
  }
  return out;
}

/**
 * Межу сусідніх рядків `left` і `right` пересунули на `by` тіків (`rowBreak.ts`):
 * ноти, паузи й повтори їхніх табів і ударних лишаються, де звучали. `was` — такти
 * обох рядків до того. Викликати в транзакції.
 */
export function moveStaffBorder(song: Song, [left, right]: readonly [Line, Line], was: readonly [LineBars, LineBars], by: number) {
  const { timeSignature } = readMeta(song.doc);
  const length = was[0].ticks;
  const border = length + by;
  /** Де починаються такти обох рядків: за ними лічать повтори. */
  const bars = was.map(({ parts }, i) => parts.filter((p) => !p.from).map((p) => p.at + (i ? length : 0)));
  const rows = [
    { line: left, ticks: length, bars: bars[0], from: 0, to: border },
    { line: right, ticks: was[1].ticks, bars: bars[1], from: border, to: length + was[1].ticks },
  ];
  for (const { id, kind } of allLanes(song.doc)) {
    if (!isStaffKind(kind)) continue;
    const clip = joinClips(kind, rows.map(({ line, ticks }) => readRange(kind, line.get(id), timeSignature, 0, ticks)));
    const repeats = new Map(rows.flatMap(({ line, bars }) => Array.from(barRepeats(line.get(id)), ([n, sides]) => [bars[n], sides] as const)));
    for (const { line, ticks, from, to } of rows) {
      const slot = staffSlotForWrite(kind, line, id);
      clearRange(kind, slot, timeSignature, 0, ticks);
      writeRange(slot, timeSignature, 0, to - from, sliceClip(clip, from, to));
      if (!repeats.size) continue;
      mapOf(slot, "repeats").clear();
      bars.flat().filter((at) => at >= from && at < to).forEach((at, n) => {
        const { start, end } = repeats.get(at) ?? {};
        if (start) toggleRepeat(slot, n, "start");
        if (end) toggleRepeat(slot, n, "end");
      });
    }
  }
}

/** Чи вміщається такт `clip` у такт завдовжки `ticks`: усе, що в ньому записано, — раніше за кінцем. */
export const clipFits = (clip: BarClip, ticks: number) => [...clip.notes, ...clip.rests].every((n) => n.time < ticks);
