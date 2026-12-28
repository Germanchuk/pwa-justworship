/**
 * Час складів (`SONG-182`–`SONG-184`, ADR-0028, ADR-0029) — один на всі голоси
 * (Вова 2026-12-26): коли співається склад, каже пісня, а доріжка вокалу
 * (`vocal.ts`) — лише якою нотою.
 *
 *   vocal: Y.Map  номер складу → { t, chord?, at?, len? }
 *     chord, at — під яким акордом (id Yjs його першої літери) і скільки тіків від його початку;
 *     t         — те саме від початку рядка: за ним час знаходять, коли той акорд стерли чи переписали;
 *     len       — скільки тягнеться; без нього — до наступного складу, але не довше цілої ноти.
 *
 * Аркуш і редактор вокалу — коло:
 *  - **Аркуш → час.** Під яким акордом склад, каже лише Аркуш (`chordsOver`).
 *    Нічого не записано — звідти ж і місце в межах акорду.
 *  - **Час → Аркуш.** Зсунули склад — час записано, а Аркуш розсунуто так, щоб
 *    кожен склад стояв під своїм акордом (`sheetLayout.ts`), а рядок починався,
 *    де вступає перший склад, і був записаний найкоротше (`rowBreak.ts`), —
 *    однією правкою.
 *  - **Знову Аркуш** (`SONG-195`). Записане місце чинне, поки склад стоїть під
 *    своїм акордом, хоч би скільки тактів чи слів додали поруч. Дописаний склад
 *    стає між сусідами. Переставили під інший акорд — час з Аркуша; повернули —
 *    знову записаний. Акорд пересунули на наступний склад — той починається з ним.
 *    Аркуш при цьому нічого не пише: усе вирішує читання.
 *  - **Точні місця** (`SONG-200`). Рядок починається рівно там, де вступає перший
 *    склад, а акорд стоїть рівно над складом, який його відкриває, — і тоді, коли у
 *    вокалі той склад зсунули трохи далі за акорд: зсув лишається в записі, а в
 *    Аркуші його не видно.
 */
import * as Y from "yjs";
import { barsOfTexts, songBars, tickCols, type LineBars } from "./bars";
import { TICKS } from "./cells";
import { memoOnDoc } from "./memo";
import { readMeta } from "./meta";
import { layout, lineAt, lineKind, textLine } from "./read";
import { padded, roomAtEnd, rowBefore, spellRows, writeRows } from "./rowBreak";
import { chordAtTick, chordsOver, chordSpans, isLaidOut, layOut, respellWords, type ChordSpan } from "./sheetLayout";
import { songOf, type Line, type Song } from "./song";
import { charIds, markLine, sungLines, type SungLine } from "./sung";
import { syllableText } from "./syllables";

/** Найкоротший крок — 1/32. */
export const MIN_STEP = 12;
/** Скільки склад тягнеться сам, без `len`, — ціла нота: далі зазвичай беруть подих. */
const HOLD = TICKS;
/** Сітки, до яких прилипає час, поки склади не злипаються: 1/8, 1/16. */
const SHEET_GRIDS = [48, 24];

type Stored = { t: number; chord?: string; at?: number; len?: number };
/** Склад у часі: `from`–`to` — тіки рядка пісні `ln`; `len` — скільки тягнеться, коли це записано. */
export type SungStep = { key: string; ln: number; from: number; to: number; len?: number; text: string };

export const sungTimeMap = (doc: Y.Doc) => doc.getMap<Stored>("vocal");

/** Скільки рядків зі словами не мають тактів: часу в них немає, тож і в редакторі вокалу їх немає. */
export function untimedLines(song: Song, timeSignature: string): number {
  const bars = songBars(song, timeSignature);
  return sungLines(song).filter((l, ln) => l.steps.length > 0 && !bars[ln].ticks).length;
}

/** Рядок слів у тактах. `ids` — id його символів; `spans` — акорди з id їхніх літер; `null` — їх набрано довільно (`chordSpans`). */
type TimedLine = SungLine & { bars: LineBars; spans: (ChordSpan & { id?: string })[] | null; ids: readonly string[] };

/** Рядки пісні в тактах, за номером рядка; без тактів чи без слів — `null`. */
const timedLines = (song: Song): (TimedLine | null)[] => timedLinesOf(song.text, readMeta(song.doc).timeSignature);

const timedLinesOf = memoOnDoc((text: Y.Text, timeSignature: string): (TimedLine | null)[] => {
  const song = songOf(text.doc!);
  const all = songBars(song, timeSignature);
  const rows = layout(song);
  const ids = charIds(text);
  return sungLines(song).map((line, ln) => {
    const [bars, row] = [all[ln], rows[ln]];
    if (!bars.ticks || !line.steps.length) return null;
    const at = textLine(song, row.first).at + 1;
    // Рядок старої пісні тримає акорди не в тексті — id у них немає.
    const spans = chordSpans(row.chords, bars)?.map((s) => ({ ...s, id: row.texts > 1 ? ids[at + s.col] : undefined })) ?? null;
    return { ...line, bars, spans, ids: ids.slice(line.at, line.at + line.words.length) };
  });
});

/** Під котрим акордом кожен склад рядка. */
const chordsOf = ({ steps, spans }: TimedLine) => (spans ? chordsOver(steps, spans) : steps.map(() => 0));
/** Межі акордів у тіках; набрано довільно — увесь рядок. */
const edgesOf = ({ spans, bars }: TimedLine) => spans?.map((s) => s.tick) ?? [0, bars.ticks];

// ── Час з Аркуша ───────────────────────────────────────────────────────────

/**
 * Коли починаються склади за місцем в Аркуші — кожен у межах свого акорду;
 * що правіше за останній акорд — під останнім, хоч би й за рискою.
 */
function sheetTimes(line: TimedLine): number[] {
  const { words, steps, spans } = line;
  const { ticks } = line.bars;
  const edges = edgesOf(line);
  // Крапки, притиснуті до свого акорду (`SONG-198`), місця не міряють: інакше все, що правіше, збилось би в його останню долю.
  const knots = line.bars.knots.filter((k, _, all) => edges.includes(k.tick) || all.filter((o) => o.tick === k.tick && o.char === k.char).length < 2);
  // Слова ширші за акорди — останній тягнеться до кінця слів, а його крапки місця вже не міряють.
  const wide = spans && steps[steps.length - 1].from >= knots[knots.length - 1].char;
  const last = edges[edges.length - 2];
  const at = columnTicks(wide ? [...knots.filter((k) => k.tick <= last), { tick: ticks, char: words.trimEnd().length }] : knots, steps[0].from);
  return snapped(
    chordsOf(line).map((n, i) => {
      // Приєднане слово без голосної стоїть ще перед акордом — склад починається з акордом.
      const t = at(spans && n ? Math.max(steps[i].from, spans[n].col) : steps[i].from);
      return { t: Math.min(t, ticks - MIN_STEP), lo: edges[n], hi: edges[n + 1] };
    }),
    ticks,
  );
}

/** На найгрубшу сітку, де склади не злипаються й не виходять за свої межі `[lo, hi)`; рівно під акордом — рівно з ним, хоч би він стояв і не на сітці. */
function snapped(raw: readonly { t: number; lo: number; hi: number }[], ticks: number): number[] {
  const onGrid = (grid: number) => raw.map(({ t, lo, hi }) => (t === lo ? lo : Math.min(Math.round(t / grid), Math.ceil(hi / grid) - 1) * grid));
  for (const grid of SHEET_GRIDS) {
    const times = onGrid(grid);
    if (times.every((t, i) => t >= raw[i].lo && t >= (times[i - 1] ?? -MIN_STEP) + MIN_STEP && t <= ticks - MIN_STEP)) return times;
  }
  // Акорд не завжди починається на сітці (п'ять слотів у такті): раніше за нього склад не стає.
  return spread(onGrid(MIN_STEP).map((t, i) => Math.max(t, raw[i].lo)), ticks);
}

/**
 * Стовпчик під акордами → тік: від початку акорду до початку наступного час
 * іде рівно. Риска й пробіли часу не мають, тож у точних вузлах (`knots`)
 * склади під ними злиплися б. Слова, що стоять ще під першою рискою
 * (`first`), починають рядок.
 */
function columnTicks(knots: LineBars["knots"], first: number) {
  const nodes = [...tickCols(knots)].map(([tick, char]) => ({ tick, char: tick ? char : Math.min(char, first) }));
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

/**
 * Склади одного акорду, `[lo, hi)`. Записаний час (`own`) лишається, поки між
 * записаними є куди стати решті. Незаписані стоять за Аркушем (`sheet`), а де
 * там між сусідами не влазять — рівно між ними.
 */
export function settle(own: readonly (number | null)[], lo: number, hi: number, sheet?: readonly number[]): number[] {
  const out = [...own];
  const start = (a: number) => (a < 0 ? lo : out[a]!);
  const end = (i: number) => (i < out.length ? out[i]! : hi);
  /** Найпізніше місце складу перед `i`: до краю акорду можна впритул — це не склад. */
  const last = (i: number) => end(i) - (i < out.length ? MIN_STEP : 1);
  for (let a = -1, i = 0; i <= out.length; i++) {
    if (i < out.length && out[i] === null) continue;
    if (last(i) - start(a) >= (i - 1 - Math.max(a, 0)) * MIN_STEP) {
      a = i;
      continue;
    }
    if (a < 0 && i === out.length) break; // складів більше, ніж влазить в акорд
    // Порядок у словах інший, ніж у часі, — вільні обидва; лише тісно — той, що далі.
    if (a >= 0 && (i === out.length || end(i) <= start(a))) out[a] = null;
    if (i < out.length) out[i] = null;
    [a, i] = [-1, -1];
  }
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== null) continue;
    let next = i;
    while (next < out.length && out[next] === null) next++;
    const from = start(i - 1);
    const first = i ? 1 : 0; // перед першим записаним — від самого початку акорду, далі — після сусіда
    const even = (grid: number) => Array.from({ length: next - i }, (_, k) => Math.round((from + ((end(next) - from) * (k + first)) / (next - i + first)) / grid) * grid);
    const fits = (times: readonly number[]) => times.every((t, k) => t >= (k ? times[k - 1] + MIN_STEP : from + first * MIN_STEP) && t <= last(next));
    const run = [...(sheet ? [sheet.slice(i, next)] : []), ...SHEET_GRIDS.map(even)].find(fits) ?? even(MIN_STEP);
    out.splice(i, next - i, ...run);
    i = next;
  }
  return out as number[];
}

// ── Читання ────────────────────────────────────────────────────────────────

/** Склади в часі за номером рядка пісні; рядок без тактів чи без слів — порожньо. */
export const sungTimes = (song: Song): SungStep[][] => readTimes(song.text, readMeta(song.doc).timeSignature);

const readTimes = memoOnDoc((text: Y.Text): SungStep[][] => {
  const song = songOf(text.doc!);
  const stored = sungTimeMap(song.doc);
  const written = new Set(charIds(text));
  return timedLines(song).map((line, ln) => {
    if (!line) return [];
    const times = timesOf(line, stored, written);
    return ended(
      line.steps.map(({ key, from, to }, i) => ({ key, ln, from: times[i], len: stored.get(key)?.len, text: syllableText(line.words, from, to) })),
      line.bars.ticks,
    );
  });
});

/** Рядок з кінцями складів: кожен тягнеться, скільки записано, а сам — цілу ноту, але не далі за наступний. */
const ended = (line: readonly Omit<SungStep, "to">[], ticks: number): SungStep[] =>
  line.map((s, i) => ({ ...s, to: Math.min(s.from + (s.len ?? HOLD), line[i + 1]?.from ?? ticks) }));

/** Часи складів рядка: записані (`stored`), поки Аркуш їм не суперечить, решта — з Аркуша. `written` — id усіх символів пісні. */
function timesOf(line: TimedLine, stored: Y.Map<Stored>, written: ReadonlySet<string>): number[] {
  const { steps, spans, bars, ids } = line;
  const sheet = sheetTimes(line);
  const [under, edges] = [chordsOf(line), edgesOf(line)];
  const placeOf = (key: string) => {
    const rec = stored.get(key);
    if (!rec) return null;
    // Акорд, під яким його записали, — у рядку: місце — від його початку. Акорд стерли чи переписали — за тіком рядка.
    const home = spans?.findIndex((s) => s.id !== undefined && s.id === rec.chord) ?? -1;
    return home >= 0 ? edges[home] + rec.at! : spans && rec.chord && written.has(rec.chord) ? -1 : rec.t;
  };
  const places = steps.map((s) => placeOf(s.key));
  const kept = places.map((t, i) => (t !== null && t >= edges[under[i]] && t < edges[under[i] + 1] ? t : null));
  // Акорд пересунули через склад: записаний під ним, той стоїть уже перед ним (а «ш», яке акорд відділяв, — знову в «пиш»).
  // Наступний тепер починає акорд, а цей — так само задовго до нього, як і був.
  under.forEach((n, i) => {
    if (!i || n === under[i - 1]) return;
    const before = [steps[i - 1].key, ...ids.slice(steps[i - 1].first, steps[i].first)].filter((key) => key !== steps[i].key);
    if (!before.some((key) => (placeOf(key) ?? -1) >= edges[n])) return;
    kept[i] = edges[n];
    const [prev, t] = [places[i - 1], places[i]];
    if (prev === null || t === null || prev < edges[n]) return;
    const early = edges[n] - (t - prev);
    if (early < edges[n] && early >= Math.max(edges[under[i - 1]], (kept[i - 2] ?? -MIN_STEP) + MIN_STEP)) kept[i - 1] = early;
  });
  if (kept.every((t) => t === null)) return sheet;
  return spread(
    edges.slice(1).flatMap((hi, n) => {
      const here = <T,>(list: readonly T[]) => list.filter((_, i) => under[i] === n);
      return settle(here(kept), edges[n], hi, here(sheet));
    }),
    bars.ticks,
  );
}

/** Чи є в рядка записаний час, відмінний від того, що видно в Аркуші: тоді його є до чого повертати. */
export function hasSungTime(song: Song, ln: number): boolean {
  const line = timedLines(song)[ln];
  if (!line) return false;
  const sheet = sheetTimes(line);
  return sungTimes(song)[ln].some((s, i) => s.from !== sheet[i] || sungTimeMap(song.doc).get(s.key)?.len !== undefined);
}

// ── Рядок після правки: лише розрахунок, записує `placeSungLine` ───────────

/** Рядок `ln` для правки: склади в часі, котрий серед них `key` і довжина рядка. */
function lineOf(song: Song, ln: number, key: string) {
  const line = sungTimes(song)[ln];
  return { line, i: line.findIndex((s) => s.key === key), ticks: songBars(song, readMeta(song.doc).timeSignature)[ln].ticks };
}

/** Рядок, де склад `i` закінчується на `end`: наступні відсуваються, скільки треба, — паузи між ними рух поглинають. */
function pushed(line: readonly SungStep[], i: number, end: number): SungStep[] {
  const out = [...line];
  for (let j = i + 1, at = end; j < line.length; at = out[j].from + line[j].to - line[j].from, j++) out[j] = { ...line[j], from: Math.max(line[j].from, at) };
  return out;
}

/** Скільки місця після складу `i`: паузи й хвіст рядка — останній склад стискається аж до 1/32. */
const roomAfter = (line: readonly SungStep[], i: number, ticks: number) =>
  line.slice(i + 1).reduce((room, s, k) => room + s.from - line[i + k].to, ticks - MIN_STEP - line[line.length - 1].from);

/** Скільки тіків перед рядком `ln` вільні: акорди в кінці попереднього рядка, під якими вже не співають (`SONG-197`). */
function roomBefore(song: Song, ln: number): number {
  const prev = rowBefore(song, ln);
  return prev >= 0 && timedLines(song)[ln]?.spans ? roomAtEnd(song, prev, ln, sungUntil(song, prev)) : 0;
}

/** Коли доспівано рядок `ln`; слів у ньому немає — 0. */
const sungUntil = (song: Song, ln: number) => sungTimes(song)[ln]?.slice(-1)[0]?.to ?? 0;

/**
 * Рядок, де склад `key` починається о `tick`, а решта після нього йде слідом
 * (`SONG-183`). Пізніше: штовхає наступні, поки є місце; місця немає — коротшає
 * сам. Раніше: тягне за собою все до першої паузи, попередній коротшає. Перший
 * склад може початись і до рядка (`from` менше за 0) — під вільними акордами
 * попереднього (`SONG-197`). Рухатись нікуди — `null`.
 */
export function movedSyllable(song: Song, ln: number, key: string, tick: number): SungStep[] | null {
  const { line, i, ticks } = lineOf(song, ln, key);
  const { from, to, len } = line[i];
  if (tick < from) {
    const by = Math.max(tick, i ? line[i - 1].from + MIN_STEP : -roomBefore(song, ln)) - from;
    if (by >= 0) return null;
    const pause = line.findIndex((s, k) => k > i && s.from !== line[k - 1].to);
    return ended(line.map((s, k) => (k < i || (pause > 0 && k >= pause) ? s : { ...s, from: s.from + by })), ticks);
  }
  const last = i === line.length - 1;
  const end = to + Math.min(tick - from, Math.max(roomAfter(line, i, ticks), 0));
  const t = Math.min(tick, (last ? ticks : end) - MIN_STEP);
  if (t <= from) return null;
  const out = pushed(line, i, end);
  out[i] = { ...line[i], from: t, len: last || len === undefined ? len : end - t };
  return ended(out, ticks);
}

/**
 * Рядок, де склад `key` закінчується на `tick` (`SONG-184`). Далі: штовхає
 * наступні, поки є місце. Ближче: лишає паузу, але `least` тіків склад триває.
 * Кінець там само — `null`.
 */
export function stretchedSyllable(song: Song, ln: number, key: string, tick: number, least = MIN_STEP): SungStep[] | null {
  const { line, i, ticks } = lineOf(song, ln, key);
  const { from, to } = line[i];
  const room = i === line.length - 1 ? ticks - to : roomAfter(line, i, ticks);
  const end = Math.max(Math.min(from + least, to), Math.min(tick, to + Math.max(room, 0)));
  if (end === to) return null;
  const out = pushed(line, i, end);
  out[i] = { ...line[i], len: end === Math.min(out[i + 1]?.from ?? ticks, from + HOLD) ? undefined : end - from };
  return ended(out, ticks);
}

/**
 * Такт, у якому стоїть `tick` рядка `ln`, — тіками того самого рядка. Рядок може
 * початись посеред такту, а сітку рахують від риски, як її й видно (`SONG-180`).
 * До початку рядка — такти рядка перед ним (`SONG-197`).
 */
function barAround(song: Song, ln: number, tick: number) {
  const all = songBars(song, readMeta(song.doc).timeSignature);
  const before = tick < 0 ? rowBefore(song, ln) : -1;
  const { parts, ticks } = all[before < 0 ? ln : before];
  const shift = before < 0 ? 0 : ticks;
  const { at, from, bar } = parts.filter((p) => p.at - shift <= tick).pop() ?? parts[0];
  const start = at - shift - from;
  return { start, end: start + bar.ticks };
}

/** Сусідня поділка сітки `grid` від `tick` рядка `ln` у бік `dir`: туди рухають кнопки. Риска такту — теж поділка. */
export function nextGrid(song: Song, ln: number, tick: number, grid: number, dir: 1 | -1) {
  const { start, end } = barAround(song, ln, dir > 0 ? tick : tick - 1);
  const cells = (tick - start) / grid;
  return Math.min(start + (dir > 0 ? Math.floor(cells) + 1 : Math.ceil(cells) - 1) * grid, end);
}

/** Найближча до `tick` поділка: до неї прилипає миша. Місце, звідки рушили (`home`), теж поділка — записаний час не завжди на сітці. */
export function nearGrid(song: Song, ln: number, tick: number, grid: number, home: number) {
  const { start, end } = barAround(song, ln, tick);
  const line = start + Math.floor((tick - start) / grid) * grid;
  const nearest = (a: number, b: number) => (Math.abs(tick - a) <= Math.abs(tick - b) ? a : b);
  return nearest(home, nearest(line, Math.min(line + grid, end)));
}

// ── Правки (у транзакції) ──────────────────────────────────────────────────

/** Записати час рядка `ln` складам з номерами `keys`. */
function record(song: Song, ln: number, line: readonly SungStep[], keys: readonly string[]) {
  const stored = sungTimeMap(song.doc);
  const { spans } = timedLines(song)[ln]!;
  keys.forEach((key, k) => {
    const { from: t, len } = line[k];
    const was = stored.get(key);
    const chord = spans?.[chordAtTick(spans, t)];
    const now: Stored = { t, ...(chord?.id && { chord: chord.id, at: t - chord.tick }), ...(len !== undefined && { len }) };
    if (was?.t !== now.t || was.chord !== now.chord || was.at !== now.at || was.len !== now.len) stored.set(key, now);
  });
  forget(song, ln, keys);
}

/** Стерти записаний час рядка, крім складів `keep`, — і тих, що вже злилися з сусідніми: інакше за ними здавалося б, що акорд щойно пересунули (`timesOf`). */
function forget(song: Song, ln: number, keep: readonly string[] = []) {
  const stored = sungTimeMap(song.doc);
  const { at, words, steps } = sungLines(song)[ln];
  [...steps.map((s) => s.key), ...charIds(song.text).slice(at, at + words.length)].forEach((key) => stored.has(key) && !keep.includes(key) && stored.delete(key));
}

/** Закріпити склади рядка `ln` — і повернути їхні номери: склад без голосної міг дістати новий. */
function pinned(song: Song, ln: number, leaves?: Parameters<typeof markLine>[2]): string[] {
  markLine(song, ln, leaves);
  return timedLines(song)[ln]!.steps.map((s) => s.key);
}

/**
 * Записати рядок `ln` таким, як його порахували `movedSyllable` чи
 * `stretchedSyllable`, і узгодити з ним Аркуш (`SONG-192`, `SONG-197`,
 * `SONG-198`): рядок починається, де вступає перший склад, акорди записано
 * найкоротше й розсунуто рівно настільки, щоб кожен склад стояв під своїм.
 */
export function placeSungLine(song: Song, ln: number, line: readonly SungStep[]) {
  const { steps, spans, words } = timedLines(song)[ln]!;
  const times = line.map((s) => s.from);
  const laid = isLaidOut(song, ln, spans);
  const prev = laid ? rowBefore(song, ln) : -1;
  const above = prev < 0 ? null : timedLines(song)[prev];
  const sung = above ? sungTimes(song)[prev] : [];
  const next = laid ? spellRows(song, prev, ln, times[0], sungUntil(song, prev)) : null;

  // Склад, який відділив акорд, відсунули від нього — він лишається складом.
  const chord = (t: number) => (t < 0 ? `<${above?.spans ? chordAtTick(above.spans, t + above.bars.ticks) : 0}` : spans && chordAtTick(spans, t));
  const parted = new Set(steps.filter((_, k) => k && chord(times[k]) === chord(times[k - 1])).map((s) => s.from));
  const keys = pinned(song, ln, (turn) => parted.has(turn.at));
  if (!next) return record(song, ln, line, keys);

  const { by, left, right } = next;
  const chords = layout(song).map((l) => (lineKind(l) === "note" ? "" : l.chords));
  if (left) chords.splice(prev < 0 ? ln : prev, prev < 0 ? 0 : 1, left.text);
  const at = ln + (left && prev < 0 ? 1 : 0);
  chords[at] = right.text;
  const bars = barsOfTexts(chords, readMeta(song.doc).timeSignature);

  const own = layOut(right.text, words, chordSpans(right.text, bars[at])!, steps, times.map((t) => t - by));
  const under = left && above?.spans && isLaidOut(song, prev, above.spans) ? chordSpans(left.text, bars[prev])! : null;
  // Попередній рядок записано заново з такту на межі, а його останній склад має лишитись під своїм акордом.
  const upper = under && layOut(left!.text, above!.words, under, above!.steps, sung.map((s) => s.from), under.findIndex((s) => s.tick >= left!.since));
  respellWords(song, ln, own.words);
  if (upper) respellWords(song, prev, upper.words);
  const [marker, aboveMarker] = [lineAt(song, ln).line, prev < 0 ? null : lineAt(song, prev).line];
  const aboveKeys = above && left ? above.steps.map((s) => s.key) : [];
  writeRows(song, { ...next, left: left && upper ? padded(left, upper.chords) : left, right: padded(right, own.chords) });
  if (aboveKeys.length) holdLine(song, rowOf(song, aboveMarker!), sung);
  record(song, rowOf(song, marker), line.map((s) => ({ ...s, from: s.from - by, to: s.to - by })), keys);
}

/** Номер рядка пісні за його маркером. */
const rowOf = (song: Song, marker: Line) => layout(song).findIndex((l) => l.line === marker);

/** Акорди рядка `ln` записано заново, а його склади звучать, де й звучали (`was`): сусідні рядки не рухаються (`SONG-183`). */
function holdLine(song: Song, ln: number, was: readonly SungStep[]) {
  const now = sungTimes(song)[ln];
  const stored = sungTimeMap(song.doc);
  if (was.every((s, i) => s.from === now[i]?.from && s.to === now[i].to && !stored.has(s.key))) return;
  const own = ended(was.map((s) => ({ ...s, len: undefined })), songBars(song, readMeta(song.doc).timeSignature)[ln].ticks);
  record(song, ln, was.map((s, i) => ({ ...s, len: own[i].to === s.to ? undefined : s.to - s.from })), pinned(song, ln));
}

/** Закріпити рядок `ln` таким, як він зараз звучить: складу дають ноту, і далі правки в Аркуші її ритму не зсувають (`SONG-195`). */
export const pinSungTime = (song: Song, ln: number) => record(song, ln, sungTimes(song)[ln], pinned(song, ln));

/** Забути записаний час рядка: далі він — той, що видно в Аркуші. */
export const resetSungTime = (song: Song, ln: number) => forget(song, ln);

/**
 * Застосунок сам переписує акорди (`transposeSong`), а записаний час тримається
 * за їхні літери. Викликати до заміни; повернене — після: прив'язує той самий
 * час до нових літер.
 */
export function holdSungTime(song: Song): () => void {
  const stored = sungTimeMap(song.doc);
  const held = sungTimes(song).filter((line) => line.some((s) => stored.has(s.key)));
  return () => held.forEach((line) => record(song, line[0].ln, line, pinned(song, line[0].ln)));
}
