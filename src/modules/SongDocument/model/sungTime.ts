/**
 * Час складів (`SONG-182`–`SONG-184`, ADR-0028, ADR-0029) — один на всі голоси
 * (Вова 2026-12-26): коли співається склад, каже пісня, а доріжка вокалу
 * (`vocal.ts`) — лише якою нотою.
 *
 *   vocal: Y.Map  номер складу → { t, chord?, at?, len?, over? }
 *     chord, at — під яким акордом (id Yjs його першої літери) і скільки тіків від його початку; менше за 0 — склад його трохи випередив;
 *     t         — те саме від початку рядка: за ним час знаходять, коли той акорд стерли чи переписали;
 *     len       — скільки тягнеться; без нього — до наступного складу, але не довше цілої ноти;
 *     over      — акорд (id його першої літери), що починався посеред складу: піде з нього на наступний — той почнеться з ним.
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
 *  - **Сітки в Аркуші немає** (`SONG-200`, ADR-0040). Акорд стоїть рівно над
 *    складом, чий початок до нього найближчий, — раніше той вступає чи пізніше:
 *    точне місце — лише в записі. Так само й на початку рядка.
 *  - **Затакт.** Рядок вступає під акордом, під яким ще співав попередній, чи
 *    йому дістається не більше за половину акорду — той у верхньому рядку, а перші
 *    його склади стоять перед першою рискою, а їхній час менший за 0: рядок
 *    лічать від його першого акорду (`pickupSpan`).
 */
import * as Y from "yjs";
import { barsOfTexts, blockAt, songBars, tickCols, type ChordBlock, type LineBars } from "./bars";
import { barTicks, TICKS } from "./cells";
import { memoOnDoc } from "./memo";
import { readMeta } from "./meta";
import { layout, lineAt, lineKind, textLine } from "./read";
import { padded, roomAtEnd, rowBefore, spellRows, writeRows } from "./rowBreak";
import { chordAtTick, chordsOver, chordSpans, isLaidOut, layOut, pickupSpan, respellWords, type ChordSpan } from "./sheetLayout";
import { songOf, type Line, type Song } from "./song";
import { charIds, markLine, sungLines, type SungLine } from "./sung";
import { syllableText } from "./syllables";

/** Найкоротший крок — 1/32. */
export const MIN_STEP = 12;
/** Скільки склад тягнеться сам, без `len`, — ціла нота: далі зазвичай беруть подих. */
const HOLD = TICKS;
/** Сітки, до яких прилипає час, поки склади не злипаються: 1/8, 1/16. */
const SHEET_GRIDS = [48, 24];

type Stored = { t: number; chord?: string; at?: number; len?: number; over?: string };
/** Склад у часі: `from`–`to` — тіки рядка пісні `ln`; `len` — скільки тягнеться, коли це записано. */
export type SungStep = { key: string; ln: number; from: number; to: number; len?: number; text: string };

export const sungTimeMap = (doc: Y.Doc) => doc.getMap<Stored>("vocal");

/** Скільки рядків зі словами не мають тактів: часу в них немає, тож і в редакторі вокалу їх немає. */
export function untimedLines(song: Song, timeSignature: string): number {
  const bars = songBars(song, timeSignature);
  return sungLines(song).filter((l, ln) => l.steps.length > 0 && !bars[ln].ticks).length;
}

/**
 * Рядок слів у тактах. `spans` — акорди з id їхніх літер; `null` — їх набрано
 * довільно (`chordSpans`). `above` — рядок, чиї такти цей продовжує (−1 — немає):
 * перший склад може вступити ще в ньому. `pickup` — під його останнім акордом
 * (затакт, `pickupSpan`): той акорд у `spans` перший.
 */
type TimedLine = SungLine & { bars: LineBars; spans: (ChordSpan & { id?: string })[] | null; above: number; pickup: boolean };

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
    // Рядок старої пісні тримає акорди не в тексті — id у них немає.
    const idAt = ({ first }: typeof row, col: number) => (textLine(song, first).kind === "chords" ? ids[textLine(song, first).at + 1 + col] : undefined);
    const spans: TimedLine["spans"] = chordSpans(row.chords, bars)?.map((s) => ({ ...s, id: idAt(row, s.col) })) ?? null;
    const above = spans && row.texts > 1 ? rowBefore(song, ln) : -1;
    const pickup = above < 0 ? null : pickupSpan({ chords: rows[above].chords, bars: all[above] }, row.chords, bars, line.words);
    if (!pickup) return { ...line, bars, spans, above, pickup: false };
    const { tick, col } = pickup;
    return { ...line, bars, spans: [{ tick, col, id: idAt(rows[above], pickup.above.col) }, ...spans!], above, pickup: true };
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
  const early = !line.pickup ? 0 : chordsOver(line.steps, line.spans!).filter((n) => !n).length;
  if (!early) return ownTimes(line);
  const rest = line.steps.slice(early);
  return [...pickupTimes(early, line.spans![0].tick), ...(rest.length ? ownTimes({ ...line, steps: rest, spans: line.spans!.slice(1) }) : [])];
}

/** Затакт із `count` складів веде рівно до риски — вісімками, а тісно — дрібніше; `from` — початок акорду, під яким його співають. */
function pickupTimes(count: number, from: number): number[] {
  const step = [...SHEET_GRIDS, MIN_STEP].find((grid) => count * grid <= -from);
  return Array.from({ length: count }, (_, i) => (step ? (i - count) * step : Math.floor(from - (i * from) / count)));
}

/** Те саме для складів під акордами самого рядка. */
function ownTimes(line: TimedLine): number[] {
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

/** Часи за зростанням, не тісніше за 1/32 і в межах `[least, ticks)`; не влазить — рівними частками. */
export function spread(times: readonly number[], ticks: number, least = 0): number[] {
  if (times.length * MIN_STEP > ticks - least) return times.map((_, i) => least + Math.floor((i * (ticks - least)) / times.length));
  const out: number[] = [];
  times.forEach((t, i) => out.push(Math.max(t, i ? out[i - 1] + MIN_STEP : least)));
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

const readTimes = memoOnDoc((text: Y.Text, timeSignature: string): SungStep[][] => {
  const song = songOf(text.doc!);
  const stored = sungTimeMap(song.doc);
  const written = new Set(charIds(text));
  const all = songBars(song, timeSignature);
  const lines = timedLines(song);
  const out: SungStep[][] = [];
  lines.forEach((line, ln) => {
    if (!line) return void out.push([]);
    const { above, steps, words, bars } = line;
    // Склад, що вступив ще до свого рядка, — після останнього складу верхнього, а той доспівують лише до нього.
    const last = out[above]?.[out[above].length - 1];
    const upTo = last ? lines[above]!.bars.ticks : 0;
    const times = timesOf(line, stored, written, above < 0 ? 0 : Math.max(last ? last.from + MIN_STEP - upTo : -Infinity, line.pickup ? line.spans![0].tick : -all[above].ticks));
    if (last && times[0] < 0) last.to = Math.min(last.to, upTo + times[0]);
    out.push(ended(steps.map(({ key, from, to }, i) => ({ key, ln, from: times[i], len: stored.get(key)?.len, text: syllableText(words, from, to) })), bars.ticks));
  });
  return out;
});

/** Рядок з кінцями складів: кожен тягнеться, скільки записано, а сам — цілу ноту, але не далі за наступний. */
const ended = (line: readonly Omit<SungStep, "to">[], ticks: number): SungStep[] =>
  line.map((s, i) => ({ ...s, to: Math.min(s.from + (s.len ?? HOLD), line[i + 1]?.from ?? ticks) }));

/**
 * Часи складів рядка: записані (`stored`), поки Аркуш їм не суперечить, решта — з
 * Аркуша. `written` — id усіх символів пісні, `least` — звідки вільно складам, що
 * вступають ще до рядка (0 — такого тут не буває).
 */
function timesOf(line: TimedLine, stored: Y.Map<Stored>, written: ReadonlySet<string>, least: number): number[] {
  const { steps, spans, bars } = line;
  const sheet = sheetTimes(line);
  const [under, edges] = [chordsOf(line), edgesOf(line)];
  /** Акорд рядка, під яким склад записали; −1 — такого тут немає. */
  const homes = steps.map(({ key }) => spans?.findIndex((s) => s.id !== undefined && s.id === stored.get(key)?.chord) ?? -1);
  /** Чи записали склад під акордом, що досі в пісні, але не в цьому рядку. */
  const isElsewhere = (i: number) => !!spans && written.has(stored.get(steps[i].key)?.chord ?? "");
  const places = steps.map(({ key }, i) => {
    const rec = stored.get(key);
    if (!rec) return null;
    // Акорд, під яким його записали, — у рядку: місце — від його початку. Акорд стерли чи переписали — за тіком рядка. Він в іншому рядку — місця тут немає.
    return homes[i] >= 0 ? edges[homes[i]] + rec.at! : isElsewhere(i) ? -Infinity : rec.t;
  });
  /** Склад стоїть під акордом, а починається ще до нього (`chordsNearest`): так записано саме під цим акордом. */
  const isEarly = (t: number, i: number) => {
    const n = under[i];
    return t < edges[n] && n !== under[i - 1] && t >= (n ? edges[n - 1] : least) && (homes[i] === n || !isElsewhere(i));
  };
  const kept = places.map((t, i) => (t !== null && ((t >= edges[under[i]] && t < edges[under[i] + 1]) || isEarly(t, i)) ? t : null));
  // Акорд пересунули через склад: записаний під ним (чи з ним посередині), той увесь стоїть уже перед ним.
  // Наступний тепер починає акорд, а цей — так само задовго до нього, як і був.
  under.forEach((n, i) => {
    if (!i || n === under[i - 1]) return;
    const [prev, t] = [places[i - 1], places[i]];
    // Акорд ще посеред того складу — на наступний він не переходив.
    if (prev === null || !spans || spans[n].col <= steps[i - 1].last) return;
    const crossed = prev >= edges[n] || homes[i - 1] === n;
    const over = stored.get(steps[i - 1].key)!.over;
    if (!crossed && (over === undefined || over !== spans[n].id)) return;
    kept[i] = edges[n];
    if (t === null || !crossed) return;
    const early = edges[n] - (t - prev);
    if (early < edges[n] && early >= Math.max(edges[under[i - 1]], (kept[i - 2] ?? -MIN_STEP) + MIN_STEP)) kept[i - 1] = early;
  });
  const start = line.pickup || kept.some((t) => t !== null && t < 0) ? Math.min(least, 0) : 0;
  if (kept.every((t) => t === null)) return line.pickup ? spread(sheet, bars.ticks, start) : sheet;
  kept.forEach((t, i) => t !== null && t < start && (kept[i] = null));
  // Склад, що випередив свій акорд, ділить час із складами попереднього (−1 — ще до рядка).
  const within = under.map((n, i) => (kept[i] !== null && kept[i]! < edges[n] ? n - 1 : n));
  return spread(
    [start, ...edges.slice(1)].flatMap((hi, k) => {
      const n = k - 1;
      const here = <T,>(list: readonly T[]) => list.filter((_, i) => within[i] === n);
      return settle(here(kept), Math.max(edges[n] ?? start, start), n < 0 ? edges[0] : hi, here(sheet));
    }),
    bars.ticks,
    start,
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

/** Рядок `ln` для правки: склади в часі, котрий серед них `key` і доки рядок може тривати. */
function lineOf(song: Song, ln: number, key: string) {
  const line = sungTimes(song)[ln];
  return { line, i: line.findIndex((s) => s.key === key), ticks: endOf(song, ln) };
}

/** Рядок, що вступає під останнім акордом рядка `ln`, — затакт. Немає такого — −1. */
const pickedUp = (song: Song, ln: number) => (timedLines(song)[ln] ? timedLines(song).findIndex((l) => l?.above === ln) : -1);

/** Доки співають рядок `ln`: до його кінця, а є затакт наступного — до затакту. */
function endOf(song: Song, ln: number): number {
  const { ticks } = songBars(song, readMeta(song.doc).timeSignature)[ln];
  const next = pickedUp(song, ln);
  return next < 0 ? ticks : ticks + Math.min(sungTimes(song)[next][0].from, 0);
}

/** Рядок, де склад `i` закінчується на `end`: наступні відсуваються, скільки треба, — паузи між ними рух поглинають. */
function pushed(line: readonly SungStep[], i: number, end: number): SungStep[] {
  const out = [...line];
  for (let j = i + 1, at = end; j < line.length; at = out[j].from + line[j].to - line[j].from, j++) out[j] = { ...line[j], from: Math.max(line[j].from, at) };
  return out;
}

/** Рядок, де склад `i` починається на `by` тіків раніше (`by` менше за 0) і тягне за собою все до першої паузи. */
function pulled(line: readonly SungStep[], i: number, by: number): SungStep[] {
  const pause = line.findIndex((s, k) => k > i && s.from !== line[k - 1].to);
  return line.map((s, k) => (k < i || (pause > 0 && k >= pause) ? s : { ...s, from: s.from + by }));
}

/** Скільки місця після складу `i`: паузи й хвіст рядка — останній склад стискається аж до 1/32. */
const roomAfter = (line: readonly SungStep[], i: number, ticks: number) =>
  line.slice(i + 1).reduce((room, s, k) => room + s.from - line[i + k].to, ticks - MIN_STEP - line[line.length - 1].from);

/** Скільки тіків перед рядком `ln` вільні: акорди в кінці попереднього рядка, під якими вже не співають (`SONG-197`). */
function roomBefore(song: Song, ln: number): number {
  const prev = rowBefore(song, ln);
  return prev >= 0 && timedLines(song)[ln]?.spans ? roomAtEnd(song, prev, ln, sungUntil(song, prev)) : 0;
}

/** Те саме, але крізь скільки завгодно рядків самих акордів: вступ, під яким не співають, вільний весь. */
function roomAbove(song: Song, ln: number): number {
  const bars = songBars(song, readMeta(song.doc).timeSignature);
  let room = roomBefore(song, ln);
  for (let own = rowBefore(song, ln), left = room; own >= 0 && left === bars[own].ticks; ) {
    const prev = rowBefore(song, own);
    left = prev < 0 ? 0 : roomAtEnd(song, prev, own, sungUntil(song, prev));
    room += left;
    own = prev;
  }
  return room;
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
    return by < 0 ? ended(pulled(line, i, by), ticks) : null;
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

// ── Запис ритму тапами (`SONG-203`) ────────────────────────────────────────

/** Настуканий чи вставлений (`SONG-215`) склад: `at` — тік від початку пісні, `len` — скільки тягнеться; без нього — до чверті такту. */
export type Tap = { key: string; at: number; len?: number };

/** Тік пісні, з якого починається кожен її рядок. */
export function lineStarts(song: Song): number[] {
  let at = 0;
  return songBars(song, readMeta(song.doc).timeSignature).map(({ ticks }) => (at += ticks) - ticks);
}

/** Найраніша межа рядків від тіку пісні `at`: точніше 1/16 її не поставити (`SONG-200`). */
const edgeAfter = (at: number) => Math.ceil(at / 24) * 24;

/** Рядок, з яким у рядка `ln` рухома межа (`SONG-197`): перший склад `ln` пересуває її. Немає такого — −1. */
const rowAbove = (song: Song, ln: number) => (isLaidOut(song, ln, timedLines(song)[ln]?.spans ?? null) ? rowBefore(song, ln) : -1);

/** Рядок слів над рядком `ln`, до якого той може дійти, забравши дорогою рядки самих акордів. Немає такого — −1. */
function sungAbove(song: Song, ln: number): number {
  let up = rowAbove(song, ln);
  while (up >= 0 && !sungTimes(song)[up].length) up = rowBefore(song, up);
  return up;
}

/** Рядок слів під рядком `ln`, коли той вступає (`entry` — тік пісні) одразу за ним: межа між ними рухома й рядків самих акордів там не лишається. Немає такого — −1. */
function nextJoined(song: Song, ln: number, entry: (next: number) => number): number {
  const next = sungTimes(song).findIndex((l, k) => k > ln && l.length > 0);
  if (next < 0 || sungAbove(song, next) !== ln) return -1;
  const end = lineStarts(song)[ln] + songBars(song, readMeta(song.doc).timeSignature)[ln].ticks;
  return rowAbove(song, next) === ln || entry(next) < end ? next : -1;
}

/**
 * Рядки, якими їх робить запис ритму: номер рядка → його склади. Настуканий склад
 * стоїть, де його настукали, і тягнеться до наступного, але не довше чверті такту
 * (Вова 2026-12-28). Решта рядка йде слідом за останнім настуканим (`SONG-183`),
 * а склади перед першим стоять.
 *
 * Час — від початку рядка, яким він є зараз, тож склад може стояти й поза ним:
 * рядок починається там, де його вступ (`SONG-197`), і межа переїде, коли
 * запишуть (`placeTaps`). Доспівали вже на місці наступного рядка — той
 * починається слідом. Межі рухати не можна — склад лишається у своєму рядку.
 */
export function tappedLines(song: Song, taps: readonly Tap[]): Map<number, SungStep[]> {
  const { timeSignature } = readMeta(song.doc);
  const longest = Math.max(Math.floor(barTicks(timeSignature) / 4 / MIN_STEP), 1) * MIN_STEP;
  const [bars, lines, starts] = [songBars(song, timeSignature), sungTimes(song), lineStarts(song)];
  const tapped = new Map(taps.map(({ key, at }) => [key, at]));
  const lengths = new Map(taps.map(({ key, len }) => [key, len ?? longest]));
  const out = new Map<number, SungStep[]>();
  /** Останній склад рядка, який щойно став: котрий то рядок і коли той склад починається, тік пісні. */
  let above = { ln: -1, at: 0 };

  lines.forEach((line, ln) => {
    if (!line.length) return;
    const own = line.map((s) => (tapped.has(s.key) ? tapped.get(s.key)! - starts[ln] : null));
    const up = sungAbove(song, ln);
    // Верхнього рядка не тапали, а цей вступає ще до його кінця — останній склад там коротшає.
    if (up >= 0 && up !== above.ln && own[0] !== null && own[0] < 0) {
      const last = lines[up][lines[up].length - 1];
      const to = Math.max(starts[ln] + own[0] - starts[up], last.from + MIN_STEP);
      if (to < last.to) out.set(up, [...lines[up].slice(0, -1), { ...last, to, len: to - last.from }]);
      above = { ln: up, at: starts[up] + last.from };
    }
    const joined = up >= 0 && up === above.ln;
    const busy = above.at - starts[ln];
    // Верхній рядок доспівують уже тут — цей починається слідом.
    if (joined && own[0] === null && line[0].from <= busy) own[0] = edgeAfter(above.at + MIN_STEP) - starts[ln];
    const first = own.findIndex((t) => t !== null);
    if (first < 0) return;
    const last = own.length - 1 - [...own].reverse().findIndex((t) => t !== null);

    let times = line.map((s) => s.from);
    let least = first ? times[first - 1] + MIN_STEP : joined ? busy + MIN_STEP : -roomAbove(song, ln);
    for (let i = first; i <= last; least = times[i++] + MIN_STEP) times[i] = Math.max(own[i] ?? times[i], least);
    const by = times[last] - line[last].from;
    const rest = by < 0 ? pulled(line, last, by) : pushed(line, last, line[last].to + by);
    for (let i = last + 1; i < line.length; i++) times[i] = rest[i].from;

    // Де рядок закінчується: де вступає наступний, коли межа між ними рухома, інакше — де й закінчувався.
    const next = nextJoined(song, ln, (k) => tapped.get(lines[k][0].key) ?? starts[k]);
    const free = next >= 0;
    const need = times[last] + (line.length - last) * MIN_STEP;
    const entry = free ? tapped.get(lines[next][0].key) : undefined;
    const edge = entry === undefined ? bars[ln].ticks : entry - starts[ln];
    const end = free && need > edge ? edgeAfter(starts[ln] + need) - starts[ln] : edge;
    const base = Math.min(times[0], 0);
    times = spread(times.map((t) => t - base), end - base).map((t) => t + base);

    const placed = line.map((s, i) => {
      if (i < first) return s;
      if (own[i] === null) return { ...s, from: times[i] };
      const room = (times[i + 1] ?? end) - times[i];
      const length = lengths.get(s.key)!;
      // Край рядка ще переїде — довжину останнього складу записуємо, хоч він і тягнеться рівно до нього.
      const written = room > Math.min(length, HOLD) || (i === line.length - 1 && end < bars[ln].ticks);
      return { ...s, from: times[i], len: written ? Math.min(room, length) : undefined };
    });
    out.set(ln, ended(placed, end));
    above = { ln, at: starts[ln] + times[line.length - 1] };
  });
  return out;
}

/** Записати настукане (`tappedLines`) — у транзакції. */
export function placeTaps(song: Song, taps: readonly Tap[]) {
  const [was, rows, starts, moved] = [sungTimes(song), layout(song), lineStarts(song), tappedLines(song, taps)];
  const after = (ln: number) => moved.get(ln) ?? was[ln];
  /** Риски тактів, тіки пісні. */
  const bars = songBars(song, readMeta(song.doc).timeSignature).flatMap(({ parts }, ln) => parts.map((p) => starts[ln] + p.at - p.from));
  /**
   * Риска, якої рядок `ln` не може віддати, тік пісні: починається посеред такту,
   * а наступний вступає ще до його кінця. У верхньому тоді ще співають — `null`.
   */
  const barOf = (ln: number) => {
    const entry = (next: number) => starts[next] + after(next)[0].from;
    const next = nextJoined(song, ln, entry);
    if (next < 0) return null;
    const bar = bars.filter((t) => t < entry(next)).pop()!;
    const up = sungAbove(song, ln);
    const sung = up < 0 ? undefined : after(up).slice(-1)[0];
    return bar < starts[ln] + after(ln)[0].from && (!sung || starts[up] + sung.from + MIN_STEP <= bar) ? bar : null;
  };
  // Такого рядка й не тапали — його однаково записуємо заново, від риски.
  was.forEach((line, ln) => {
    const bar = line.length && !moved.has(ln) && moved.size ? barOf(ln) : null;
    if (bar !== null && bar < starts[ln]) moved.set(ln, line);
  });
  const lines = [...moved]
    .sort(([a], [b]) => a - b)
    .map(([ln, line]) => {
      const up = sungAbove(song, ln);
      const sungTo = up < 0 ? undefined : starts[up] + after(up)[after(up).length - 1].to;
      return { marker: rows[ln].line, start: starts[ln], line, bar: barOf(ln), sungTo, later: line[0].from > was[ln][0].from };
    });
  // Межу двох рядків рухає перший склад нижнього. Він пізніше — спершу нижній: верхньому стане де доспівати.
  // Раніше — спершу верхній: він звільнить місце.
  const runs: (typeof lines)[] = [];
  lines.forEach((l) => void (l.later && runs.length ? runs[runs.length - 1].unshift(l) : runs.push([l])));
  runs.flat().forEach(({ marker, start, line, bar, sungTo }) => {
    // За раз рядок забирає акорди лише одного рядка над собою, а вступ буває з кількох.
    for (let room = 1, from = -1, was = NaN; room && from < 0; ) {
      const ln = rowOf(song, marker);
      const by = start - lineStarts(song)[ln];
      if (by === was) break; // початок рядка далі не йде: вище ще співають, і рядок вступає затактом
      was = by;
      const { ticks } = songBars(song, readMeta(song.doc).timeSignature)[ln];
      from = line[0].from + by;
      room = from < 0 ? roomBefore(song, ln) : 0;
      const base = from < 0 ? Math.max(from, -room) : 0;
      const times = spread(line.map((s) => s.from + by - base), ticks - base);
      placeSungLine(song, ln, line.map((s, i) => ({ ...s, ln, from: times[i] + base })), bar === null ? undefined : bar - start + by, sungTo);
      if (from >= -room) break;
    }
  });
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
  const row = timedLines(song)[ln]!;
  const { spans, steps } = row;
  const stands = chordsOf(row);
  keys.forEach((key, k) => {
    const { from: t, len } = line[k];
    const was = stored.get(key);
    // Стоїть першим під акордом, який трохи випередив, — записуємо за тим акордом (`at` менше за 0).
    const early = spans && stands[k] !== stands[k - 1] && t < spans[stands[k]].tick && chordAtTick(spans, t) >= stands[k] - 1;
    const chord = spans?.[early ? stands[k] : chordAtTick(spans, t)];
    const over = spans?.slice(1, -1).filter((s) => s.col > steps[k].first && s.col <= steps[k].last).pop()?.id;
    const now: Stored = { t, ...(chord?.id && { chord: chord.id, at: t - chord.tick }), ...(len !== undefined && { len }), ...(over && { over }) };
    if (was?.t !== now.t || was.chord !== now.chord || was.at !== now.at || was.len !== now.len || was.over !== now.over) stored.set(key, now);
  });
  forget(song, ln, keys);
}

/** Стерти записаний час рядка, крім складів `keep`, — і тих, що вже злилися з сусідніми: поділені знову, вони стали б на застарілий час. */
function forget(song: Song, ln: number, keep: readonly string[] = []) {
  const stored = sungTimeMap(song.doc);
  const { at, words, steps } = sungLines(song)[ln];
  [...steps.map((s) => s.key), ...charIds(song.text).slice(at, at + words.length)].forEach((key) => stored.has(key) && !keep.includes(key) && stored.delete(key));
}

/** Закріпити склади рядка `ln` — і повернути їхні номери: склад без голосної міг дістати новий. */
function pinned(song: Song, ln: number): string[] {
  markLine(song, ln);
  return timedLines(song)[ln]!.steps.map((s) => s.key);
}

/**
 * Записати рядок `ln` таким, як його порахували `movedSyllable` чи
 * `stretchedSyllable`, і узгодити з ним Аркуш (`SONG-192`, `SONG-197`,
 * `SONG-198`): рядок починається, де вступає перший склад, акорди записано
 * найкоротше й розсунуто рівно настільки, щоб кожен склад стояв під своїм.
 * `bar` — риска, якої рядок не може віддати: наступний вступає ще в її такті, а
 * запис без жодної риски — вже не такти. `sungTo` — доки, тік пісні, співатимуть
 * рядок над цим, коли його запишуть слідом.
 */
export function placeSungLine(song: Song, ln: number, line: readonly SungStep[], bar = Infinity, sungTo?: number) {
  const { steps, spans, words } = timedLines(song)[ln]!;
  const times = line.map((s) => s.from);
  const laid = isLaidOut(song, ln, spans);
  const prev = laid ? rowBefore(song, ln) : -1;
  const above = prev < 0 ? null : timedLines(song)[prev];
  const sung = above ? sungTimes(song)[prev] : [];
  const busy = sungTo === undefined || prev < 0 ? sungUntil(song, prev) : Math.max(sungTo - lineStarts(song)[prev], 0);
  const last = sung[sung.length - 1]?.from;
  const spell = (start: number) => spellRows(song, prev, ln, [start, ...times.slice(1)], busy, last);
  const next = laid ? ((bar < times[0] ? spell(bar) : null) ?? spell(times[0])) : null;

  // Сусідні рядки звучать, де й звучали. Лише після самого рядка: верхній доспівують до його затакту, а нижній може вступати під його акордом.
  const beside = [prev, pickedUp(song, ln)].flatMap((k) => (k >= 0 && sungTimes(song)[k].length ? [{ marker: lineAt(song, k).line, was: sungTimes(song)[k] }] : []));
  const hold = () => beside.forEach(({ marker, was }) => holdLine(song, rowOf(song, marker), was));

  const keys = pinned(song, ln);
  if (!next) {
    record(song, ln, line, keys);
    return hold();
  }

  const { by, left, right } = next;
  const chords = layout(song).map((l) => (lineKind(l) === "note" ? "" : l.chords));
  if (left) chords.splice(prev < 0 ? ln : prev, prev < 0 ? 0 : 1, left.text);
  const at = ln + (left && prev < 0 ? 1 : 0);
  chords[at] = right.text;
  const bars = barsOfTexts(chords, readMeta(song.doc).timeSignature);

  const pickup = left && prev >= 0 ? pickupSpan({ chords: left.text, bars: bars[prev] }, right.text, bars[at], words.trimStart()) : null;
  const own = layOut(right.text, words, [...(pickup ? [pickup] : []), ...chordSpans(right.text, bars[at])!], steps, times.map((t) => t - by));
  const under = left && above?.spans && isLaidOut(song, prev, above.spans) ? [...above.spans.slice(0, above.pickup ? 1 : 0), ...chordSpans(left.text, bars[prev])!] : null;
  // Попередній рядок записано заново з такту на межі, а його останній склад має лишитись під своїм акордом.
  const upper = under && layOut(left!.text, above!.words, under, above!.steps, sung.map((s) => s.from), under.findIndex((s) => s.tick >= left!.since));
  respellWords(song, ln, own.words);
  if (upper) respellWords(song, prev, upper.words);
  const marker = lineAt(song, ln).line;
  writeRows(song, { ...next, left: left && upper ? padded(left, upper.chords) : left, right: padded(right, own.chords) });
  record(song, rowOf(song, marker), line.map((s) => ({ ...s, from: s.from - by, to: s.to - by })), keys);
  hold();
}

/**
 * Узгодити з вокалом увесь Аркуш (`SONG-204`): кожен рядок записано так, ніби його
 * час щойно правили, а звучить усе, де й звучало.
 */
export function alignSheet(song: Song) {
  const lines = timedLines(song).flatMap((l, ln) => (l && isLaidOut(song, ln, l.spans) ? [lineAt(song, ln).line] : []));
  // Згори донизу: рядок забирає чи лишає акорди верхнього, коли той уже на місці.
  lines.forEach((marker) => {
    const ln = rowOf(song, marker);
    placeSungLine(song, ln, sungTimes(song)[ln]);
  });
}

/** Номер рядка пісні за його маркером. */
const rowOf = (song: Song, marker: Line) => layout(song).findIndex((l) => l.line === marker);

/** Акорди рядка `ln` записано заново, а його склади звучать, де й звучали (`was`): сусідні рядки не рухаються (`SONG-183`). */
function holdLine(song: Song, ln: number, was: readonly SungStep[]) {
  const now = sungTimes(song)[ln];
  const stored = sungTimeMap(song.doc);
  if (was.every((s, i) => s.from === now[i]?.from && s.to === now[i].to && !stored.has(s.key))) return;
  const own = ended(was.map((s) => ({ ...s, len: undefined })), endOf(song, ln));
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

/** Акорд, під яким звучить склад рядка `ln` о `from`; затакт — під останнім акордом попереднього рядка. */
export function chordAt(song: Song, timeSignature: string, { ln, from }: Pick<SungStep, "ln" | "from">): ChordBlock | undefined {
  const above = from < 0 ? rowBefore(song, ln) : -1;
  const bars = songBars(song, timeSignature);
  const [row, at] = above < 0 ? [ln, from] : [above, bars[above].ticks + from];
  return bars[row].blocks.find((b) => at >= b.from && at < b.to);
}

/** Акорд і склади під ним у рядку пісні `ln` — символи `[від, до)` рядків акордів і слів. */
export type ChordSpot = { ln: number; chords?: [number, number]; words?: [number, number] };

/**
 * Акорд, що звучить у тік `tick` рядка `ln`, — де його видно в Аркуші
 * (`SONG-205`): назва з крапками й склади, що стоять під ним. Акорд, що тягнеться
 * крізь кінець рядка, — в обох рядках, і затакт під ним (`SONG-200`) — теж.
 * Де акорду немає — сама тиша (`blockAt`).
 */
export function chordOver(song: Song, ln: number, tick: number): ChordSpot[] {
  const bars = songBars(song, readMeta(song.doc).timeSignature);
  let block = blockAt(bars[ln], tick);
  while (block?.tail) {
    do ln--;
    while (!bars[ln].ticks);
    block = blockAt(bars[ln], bars[ln].ticks - 1);
  }
  const lines = timedLines(song);
  const out: ChordSpot[] = [];
  while (block) {
    const { from, to, charFrom, charTo, runs }: ChordBlock = block;
    out.push({ ln, chords: [charFrom, charTo], ...wordsUnder(lines[ln], from, charFrom, blockAt(bars[ln], to)?.charFrom) });
    const pickup = to === bars[ln].ticks ? lines.findIndex((l) => l?.pickup && l.above === ln) : -1;
    if (pickup >= 0) out.push({ ln: pickup, ...wordsUnder(lines[pickup], lines[pickup]!.spans![0].tick) });
    if (!runs) break;
    ln = bars.findIndex((row, i) => i > ln && row.ticks > 0);
    block = blockAt(bars[ln], 0);
  }
  return out;
}

/** Слова рядка під його акордом, що починається о `from`; акорди набрано довільно — за стовпчиками `[col, next)`. */
function wordsUnder(line: TimedLine | null, from: number, col = 0, next = Infinity): { words?: [number, number] } {
  const under = line && chordsOf(line);
  const here = line?.steps.filter((s, i) => (line.spans ? line.spans[under![i]].tick === from : s.first >= col && s.first < next));
  return here?.length ? { words: [here[0].from, here[here.length - 1].to] } : {};
}
