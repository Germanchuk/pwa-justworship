/**
 * Час складів (`SONG-182`–`SONG-184`, ADR-0028) — один на всі голоси (Вова
 * 2026-12-26): коли співається склад, каже пісня, а доріжка вокалу
 * (`vocal.ts`) — лише якою нотою.
 *
 *   vocal: Y.Map  номер складу → { t, len? }
 *     t    — коли починається, тіки від початку рядка пісні;
 *     len  — скільки тягнеться; без нього — до наступного складу, але не довше цілої ноти.
 *
 * Аркуш і редактор вокалу — коло:
 *  - **Аркуш → час.** Рядок, часу якого не правили, читається з Аркуша: склад
 *    починається там, де стоїть під акордами.
 *  - **Час → Аркуш.** Зсунули склад — час записано, а Аркуш розсунуто так, щоб
 *    кожен склад стояв під своїм акордом (`sheetLayout.ts`), однією правкою.
 *  - **Знову Аркуш.** Записаний час чинний, поки склад стоїть під акордом, що
 *    тоді звучить. Переставили під інший — час знову з Аркуша; повернули —
 *    знову записаний. Аркуш при цьому нічого не пише: усе вирішує читання.
 */
import * as Y from "yjs";
import { songBars, type LineBars } from "./bars";
import { TICKS } from "./cells";
import { memoOnDoc } from "./memo";
import { readMeta } from "./meta";
import { layout } from "./read";
import { chordSpans, laySheet, standsUnder, type ChordSpan } from "./sheetLayout";
import { songOf, type Song } from "./song";
import { markLine, sungLines, type SungLine, type Syllable } from "./sung";
import { syllableText } from "./syllables";

/** Найкоротший крок — 1/32. */
export const MIN_STEP = 12;
/** Скільки склад тягнеться сам, без `len`, — ціла нота: далі зазвичай беруть подих. */
const HOLD = TICKS;
/** Сітки, до яких прилипає час з Аркуша: 1/8, 1/16. */
const SHEET_GRIDS = [48, 24];

type Stored = { t: number; len?: number };
/** Склад у часі: `from`–`to` — тіки рядка пісні `ln`. */
export type SungStep = { key: string; ln: number; from: number; to: number; text: string };

export const sungTimeMap = (doc: Y.Doc) => doc.getMap<Stored>("vocal");

/** Скільки рядків зі словами не мають тактів: часу в них немає, тож і в редакторі вокалу їх немає. */
export function untimedLines(song: Song, timeSignature: string): number {
  const bars = songBars(song, timeSignature);
  return sungLines(song).filter((l, ln) => l.steps.length > 0 && !bars[ln].ticks).length;
}

// ── Час з Аркуша ───────────────────────────────────────────────────────────

/**
 * Коли починаються склади за місцем під акордами — кожен у межах свого;
 * `null` — склад за краєм акордів, під ним нічого не звучить.
 */
function sheetTimes({ steps }: SungLine, { ticks, knots, blocks }: LineBars): (number | null)[] {
  const edge = knots[knots.length - 1].char;
  const at = columnTicks(knots, steps[0].from);
  const changes = [0, ...blocks.flatMap((b) => [b.from, b.to]), ticks];
  const times = snapped(
    steps
      .filter((s) => s.from < edge)
      .map((s) => {
        const t = at(s.from);
        return { t, lo: Math.max(...changes.filter((c) => c <= t)), hi: Math.min(...changes.filter((c) => c > t)) };
      }),
    ticks,
  );
  return steps.map((_, i) => times[i] ?? null);
}

/** Слова ширші за акорди — склади йдуть пропорційно довжині рядка. */
function evenTimes({ words, steps }: SungLine, { ticks }: LineBars): number[] {
  const width = words.trimEnd().length;
  return snapped(steps.map((s) => ({ t: (s.from / width) * ticks, lo: 0, hi: ticks })), ticks);
}

/** На найгрубшу сітку, де склади не злипаються й не виходять за свої межі `[lo, hi)`. */
function snapped(raw: readonly { t: number; lo: number; hi: number }[], ticks: number): number[] {
  const onGrid = (grid: number) => raw.map(({ t, hi }) => Math.min(Math.round(t / grid), Math.ceil(hi / grid) - 1) * grid);
  for (const grid of SHEET_GRIDS) {
    const times = onGrid(grid);
    if (times.every((t, i) => t >= raw[i].lo && t > (times[i - 1] ?? -1) && t <= ticks - MIN_STEP)) return times;
  }
  return spread(onGrid(MIN_STEP), ticks);
}

/**
 * Стовпчик під акордами → тік: від початку акорду до початку наступного час
 * іде рівно. Риска й пробіли часу не мають, тож у точних вузлах (`knots`)
 * склади під ними злиплися б. Слова, що стоять ще під першою рискою
 * (`first`), починають рядок.
 */
function columnTicks(knots: LineBars["knots"], first: number) {
  const starts = new Map<number, number>();
  knots.forEach(({ tick, char }) => starts.set(tick, Math.max(char, starts.get(tick) ?? 0)));
  const nodes = [...starts].map(([tick, char]) => ({ tick, char: tick ? char : Math.min(char, first) }));
  return (col: number) => {
    const i = nodes.findIndex((n) => n.char > col);
    if (i < 1) return i < 0 ? nodes[nodes.length - 1].tick : 0;
    const [a, b] = [nodes[i - 1], nodes[i]];
    return a.tick + ((col - a.char) / (b.char - a.char)) * (b.tick - a.tick);
  };
}

/** Часи за зростанням, не тісніше за 1/32 і в межах `ticks`; не влазить — рівними частками. */
export function spread(times: readonly number[], ticks: number): number[] {
  if (times.length * MIN_STEP > ticks) return times.map((_, i) => Math.floor((i * ticks) / times.length));
  const out: number[] = [];
  times.forEach((t, i) => out.push(Math.max(t, i ? out[i - 1] + MIN_STEP : 0)));
  for (let i = out.length - 1, end = ticks; i >= 0; end = out[i--]) out[i] = Math.min(out[i], end - MIN_STEP);
  return out;
}

/** Склади без часу (`null`) — рівно між сусідами, у яких він є. */
export function fillGaps(times: readonly (number | null)[], ticks: number): number[] {
  const out = [...times];
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== null) continue;
    let next = i;
    while (next < out.length && out[next] === null) next++;
    const [from, to] = [i ? out[i - 1]! : 0, next < out.length ? out[next]! : ticks];
    // Перед першим відомим — від самого початку, інакше — після сусіда.
    const [n, first] = i ? [next - i + 1, 1] : [next, 0];
    for (let k = i; k < next; k++) out[k] = Math.round((from + ((to - from) * (k - i + first)) / n) / MIN_STEP) * MIN_STEP;
  }
  return out as number[];
}

// ── Читання ────────────────────────────────────────────────────────────────

/** Склади в часі за номером рядка пісні; рядок без тактів чи без слів — порожньо. */
export const sungTimes = (song: Song): SungStep[][] => readTimes(song.text, readMeta(song.doc).timeSignature);

const readTimes = memoOnDoc((text: Y.Text, timeSignature: string): SungStep[][] => {
  const song = songOf(text.doc!);
  const stored = sungTimeMap(song.doc);
  const bars = songBars(song, timeSignature);
  const rows = layout(song);
  return sungLines(song).map((line, ln) => {
    const { ticks } = bars[ln];
    if (!ticks || !line.steps.length) return [];
    const times = timesOf(line, bars[ln], chordSpans(rows[ln].chords, bars[ln]), line.steps.map((s) => stored.get(s.key)?.t));
    return line.steps.map(({ key, from, to }, i) => ({
      key,
      ln,
      from: times[i],
      to: Math.min(times[i] + (stored.get(key)?.len ?? HOLD), times[i + 1] ?? ticks),
      text: syllableText(line.words, from, to),
    }));
  });
});

/** Часи складів рядка: записані `own`, поки Аркуш їм не суперечить, решта — з Аркуша. */
function timesOf(line: SungLine, bars: LineBars, spans: ChordSpan[] | null, own: readonly (number | undefined)[]): number[] {
  const { words, steps } = line;
  const sheet = sheetTimes(line, bars);
  if (own.every((t) => t === undefined)) return sheet.includes(null) ? evenTimes(line, bars) : (sheet as number[]);
  const kept = steps.map((s, i) => own[i] !== undefined && own[i]! < bars.ticks && (!spans || standsUnder(words, s, spans, own[i]!)));
  const out = steps.map((_, i) => (kept[i] ? own[i]! : sheet[i]));
  // Порядок у словах — порядок у часі: записане, що йому суперечить, теж поступається Аркушу.
  for (let prev = -1, i = 0; i < out.length; i++) {
    if (out[i] === null) continue;
    if (prev < 0 || out[i]! > out[prev]!) {
      prev = i;
      continue;
    }
    const wrong = [prev, i].filter((k) => kept[k]);
    wrong.forEach((k) => ([kept[k], out[k]] = [false, sheet[k]]));
    if (!wrong.length) out[i] = null;
    [prev, i] = [-1, -1]; // від початку: сусіди могли розійтися
  }
  return spread(fillGaps(out, bars.ticks), bars.ticks);
}

/** Чи правили час рядка: тоді його є до чого повертати. */
export const hasSungTime = (song: Song, ln: number): boolean => sungLines(song)[ln].steps.some((s) => sungTimeMap(song.doc).has(s.key));

// ── Правки (у транзакції) ──────────────────────────────────────────────────

/** Записати час рядка `ln` — усім його складам — і розкласти під нього Аркуш; `len` — нова довжина складу `i`. */
function place(song: Song, ln: number, times: readonly number[], i?: number, len?: number) {
  markLine(song, ln);
  const stored = sungTimeMap(song.doc);
  sungLines(song)[ln].steps.forEach(({ key }, k) => {
    const was = stored.get(key);
    const now = { t: times[k], len: k === i ? len : was?.len };
    if (was?.t !== now.t || was?.len !== now.len) stored.set(key, now.len === undefined ? { t: now.t } : { t: now.t, len: now.len });
  });
  lay(song, ln, times);
}

const lay = (song: Song, ln: number, times: readonly number[]) =>
  laySheet(song, ln, songBars(song, readMeta(song.doc).timeSignature)[ln], sungLines(song)[ln].steps as Syllable[], times);

/** Рядок `ln` для правки: склади в часі, котрий серед них `key` і довжина рядка. */
function lineOf(song: Song, ln: number, key: string) {
  const line = sungTimes(song)[ln];
  return { line, i: line.findIndex((s) => s.key === key), ticks: songBars(song, readMeta(song.doc).timeSignature)[ln].ticks };
}

/** Сусідня поділка сітки `grid` від `tick` у бік `dir`. */
export const nextGrid = (tick: number, grid: number, dir: 1 | -1) => (dir > 0 ? Math.floor(tick / grid) + 1 : Math.ceil(tick / grid) - 1) * grid;

/** Часи рядка, коли склад `i` закінчується на `end`: наступні відсуваються, скільки треба, — паузи між ними рух поглинають. */
function pushed(line: readonly SungStep[], i: number, end: number): number[] {
  const out = line.map((s) => s.from);
  for (let j = i + 1, at = end; j < line.length; at = out[j] + line[j].to - line[j].from, j++) out[j] = Math.max(out[j], at);
  return out;
}

/** Скільки місця після складу `i`: паузи й хвіст рядка — останній склад стискається аж до 1/32. */
const roomAfter = (line: readonly SungStep[], i: number, ticks: number) =>
  line.slice(i + 1).reduce((room, s, k) => room + s.from - line[i + k].to, ticks - MIN_STEP - line[line.length - 1].from);

/**
 * Склад — на поділку `grid` пізніше чи раніше, і рядок після нього — з ним
 * (`SONG-183`). Пізніше: штовхає наступні, поки є місце; місця немає — коротшає
 * сам. Раніше: тягне за собою все до першої паузи, попередній коротшає. За межі
 * рядка не виходить.
 */
export function moveSyllable(song: Song, ln: number, key: string, grid: number, dir: 1 | -1) {
  const { line, i, ticks } = lineOf(song, ln, key);
  const { from, to } = line[i];
  const next = nextGrid(from, grid, dir);
  const len = sungTimeMap(song.doc).get(key)?.len;
  if (dir < 0) {
    const by = Math.max(next, i ? line[i - 1].from + MIN_STEP : 0) - from;
    if (by >= 0) return;
    const times = line.map((s) => s.from);
    times[i] += by;
    for (let j = i + 1; j < line.length && line[j].from === line[j - 1].to; j++) times[j] += by;
    return place(song, ln, times);
  }
  const last = i === line.length - 1;
  const end = to + Math.min(next - from, Math.max(roomAfter(line, i, ticks), 0));
  const t = Math.min(next, (last ? ticks : end) - MIN_STEP);
  if (t <= from) return;
  const times = pushed(line, i, end);
  times[i] = t;
  place(song, ln, times, i, last || len === undefined ? len : end - t);
}

/**
 * Кінець складу — на поділку `grid` далі чи ближче (`SONG-184`). Далі: штовхає
 * наступні, поки є місце. Ближче: лишає паузу, але `least` тіків склад триває.
 */
export function stretchSyllable(song: Song, ln: number, key: string, grid: number, dir: 1 | -1, least = MIN_STEP) {
  const { line, i, ticks } = lineOf(song, ln, key);
  const { from, to } = line[i];
  const step = nextGrid(to, grid, dir) - to;
  const by = dir > 0 ? Math.min(step, i === line.length - 1 ? ticks - to : roomAfter(line, i, ticks)) : Math.max(step, from + least - to);
  if (by * dir <= 0) return;
  const end = to + by;
  const times = pushed(line, i, end);
  place(song, ln, times, i, end === Math.min(times[i + 1] ?? ticks, from + HOLD) ? undefined : end - from);
}

/** Забути записаний час рядка: далі він — той, що видно в Аркуші. */
export const resetSungTime = (song: Song, ln: number) => sungLines(song)[ln].steps.forEach((s) => sungTimeMap(song.doc).delete(s.key));

/**
 * Застосунок сам міняє акорди (`transposeSong`): назви стають довші чи
 * коротші, і склади з'їхали б під сусідні. Викликати до заміни; повернене —
 * після: знову розкладає рядки із записаним часом.
 */
export function holdSungTime(song: Song): () => void {
  const held = sungTimes(song).flatMap((line, ln) => (line.length && hasSungTime(song, ln) ? [{ ln, times: line.map((s) => s.from) }] : []));
  return () => held.forEach(({ ln, times }) => lay(song, ln, times));
}
