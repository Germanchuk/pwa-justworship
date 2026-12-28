/**
 * Запис акордів під час авто-узгодження (`SONG-197`, `SONG-198`, ADR-0031,
 * ADR-0032): де закінчується один рядок акордів і починається наступний і як
 * коротко це записати.
 *
 *   | Em |                          | Em |G|
 *   /1 куплет:                →     /1 куплет:
 *   | G . . . | D . . . |           |D|
 *   Боже мій                         Боже мій      («Бо» зсунули на такт)
 *
 * **Рядок починається, де вступають слова.** Перед ними — щонайбільше пробіл під
 * рискою, тож усе, що звучить перед першим складом, — кінець попереднього рядка акордів.
 * Межа рядків — завжди акорд, а не точна доля (`SONG-200`, ADR-0039): акорд
 * стоїть над складом, чий початок до нього найближчий (ADR-0040). Склад вступає посеред
 * акорду, під яким уже співав попередній рядок, чи рядку дістається не більше
 * за половину акорду
 * (ADR-0041), — це затакт: такт лишається
 * відкритим, а слова починаються перед першою рискою.
 *
 *   |G            |G
 *   … йде наш Цар
 *                |Em
 *   Світло для світу
 *
 * **Запис найкоротший.** Такт ділиться на свої слоти порівну (`SONG-30`), тож
 * `| G . . . |` і `|G|` — той самий час. Слотів лишається рівно стільки, щоб на
 * них припали акорди й межі приміток, поставлених на крапку: крапки — лише про
 * частки акордів у такті.
 * Пробіл — лише між двома акордами.
 *
 * Часу пісні це не міняє — лише від котрого рядка його лічать. Тому за межею
 * їде все, що в цих рядках стоїть у часі: таби й ударні, задуми, примітки.
 * Склади й пробіли під них — `sungTime.ts`, `sheetLayout.ts`.
 */
import { isCleanDivision, isWeightless, tokenizeChordLine } from "#modules/SingleSong/services/songChords/chordLineToProgressionMapWithKeys";
import { pulsesPerBar, songBars, type LineBars } from "./bars";
import { movePlansBorder } from "./dynamics";
import { readMeta } from "./meta";
import { carryNotes, markedEdges } from "./notes/move";
import { layout, lineAt, lineKind, textKind, textLine } from "./read";
import { splitLine } from "./rules/enter";
import { mergeLine } from "./rules/merge";
import { chordsNearest, chordSpans, type Pad } from "./sheetLayout";
import type { Pos, Song } from "./song";
import { moveStaffBorder } from "./staff";
import { removeLine, replaceIn } from "./write";

/** «x2» у кінці рядка акордів: дописане за ним читалось би як повторене. */
const REPEATED = /\(?[xхXХ×]\d+\)?\s*$/;
/** З якої поділки починається рядок, коли з акорду його не записати, — 1/16. */
const START_GRID = 24;

const barsOf = (song: Song) => songBars(song, readMeta(song.doc).timeSignature);

/**
 * Рядок пісні, чиї акорди продовжує рядок `ln` (`SONG-174`): слова, порожні рядки й
 * структурні примітки між ними не рахуються. Немає такого — −1. Слова без тактів
 * (`SONG-182`) ним не стають: дописаний акорд дав би їм час.
 */
export function rowBefore(song: Song, ln: number): number {
  const rows = layout(song);
  const bars = barsOf(song);
  for (let i = ln - 1; i >= 0; i--) {
    const { chords, words, texts } = rows[i];
    if (lineKind(rows[i]) === "note" || !chords.trim()) continue;
    // Акорди давньої пісні ще не рядком тексту — дописувати нема куди.
    return chords.includes("|") && !REPEATED.test(chords) && (!words || (texts === 2 && bars[i].ticks)) ? i : -1;
  }
  return -1;
}

/**
 * Запис рядка акордів. Час тут — від початку попереднього рядка (`left`), а
 * немає його — від початку самого рядка.
 */
type Token = {
  /** Котрий рядок: 0 — попередній, 1 — цей. */
  row: 0 | 1;
  text: string;
  start: number;
  end: number;
  /** Коли звучить; `null` — риска чи запис без часу (`x2`, хвіст після `!`, відкритий край). */
  time: [number, number] | null;
};
/** Запис у новому рядку: `pos` — де стоїть; `was` — ким був (у крапок — ніким: їх дописують і прибирають). */
type Item = { text: string; from: number; to: number; pos: number; was: Token[] };
/** Новий рядок акордів. `head` — скільки символів на початку лишається, як набрано; `since` — з якого тіку рядка запис новий. */
export type Spelled = { text: string; items: Item[]; head: number; since: number };
/** Два сусідні рядки, записані заново: `by` — на скільки тіків пізніше (раніше — менше за 0) починається другий. */
export type RowSpelling = { rows: Rows; by: number; left: Spelled | null; right: Spelled };
/** Із затактом рядок акордів починається з пробілу: слова — перед першим акордом. */
const PICKUP = " ";

const isDot = (t: { text: string }) => t.text === ".";
const isBar = (t: { text: string }) => t.text === "|";

function tokensOf(chords: string, { knots, ticks }: LineBars, row: 0 | 1, start: number): Token[] {
  const at = new Map(knots.map((k) => [k.char, k.tick]));
  return tokenizeChordLine(chords).map(({ token, charStart, charEnd }) => {
    const [from, to] = [at.get(charStart), at.get(charEnd)];
    const timed = token !== "|" && ticks > 0 && from !== undefined && to !== undefined && to > from;
    return { row, text: token, start: charStart, end: charEnd, time: timed ? [start + from, start + to] : null };
  });
}

/** Рядки `prev` (−1 — немає) і `ln` з їхніми тактами — усе, що треба, щоб записати їх заново. */
function rowsToSpell(song: Song, prev: number, ln: number) {
  const { timeSignature } = readMeta(song.doc);
  const bars = barsOf(song);
  const length = prev < 0 ? 0 : bars[prev].ticks;
  const [left, right] = [prev < 0 ? null : lineAt(song, prev), lineAt(song, ln)];
  const tokens = [left ? tokensOf(left.chords, bars[prev], 0, 0) : [], tokensOf(right.chords, bars[ln], 1, length)] as const;
  const parts = [...(left ? bars[prev].parts : []), ...bars[ln].parts.map((p) => ({ ...p, at: p.at + length }))];
  // Межі приміток, поставлені на крапку: стерта крапка забрала б позначене.
  const holds = markedEdges(song).flatMap(({ at, end }) => {
    const row = left && at.line === left.first ? tokens[0] : at.line === right.first ? tokens[1] : [];
    const dot = edgeToken(row, at.offset, end);
    return dot && isDot(dot) && dot.time ? [dot.time[end ? 1 : 0]] : [];
  });
  return { prev, ln, left, right, tokens, parts, holds, length, pulses: pulsesPerBar(timeSignature) };
}
type Rows = ReturnType<typeof rowsToSpell>;

/** Запис, на якому починається (`end` — закінчується) позначене до символу `offset`. */
const edgeToken = (row: readonly Token[], offset: number, end: boolean) => (end ? row.filter((t) => t.start < offset).pop() : row.find((t) => t.end > offset));

/** Такт, у якому стоїть запис, — коли його можна поділити інакше: чистий і весь у цих двох рядках. */
function evenBar({ parts, prev, ln }: Rows, tick: number) {
  const part = parts.find((p) => tick >= p.at && tick < p.at + p.to - p.from);
  return part?.bar.even && part.bar.parts.every((p) => p.ln === prev || p.ln === ln) ? { start: part.at - part.from, ticks: part.bar.ticks } : null;
}

/** Записи між двома рисками, з тіку `start`, — найменшою кількістю слотів, на які припадають акорди й `edges`; поділити інакше не можна — як є. */
function shortest(rows: Rows, slots: readonly Token[], start: number, edges: readonly number[]): Omit<Item, "pos">[] {
  const asIs = () => {
    let at = start; // запис без часу стоїть за попереднім
    return slots.map((t) => {
      const [from, to] = t.time ?? [at, at];
      at = from;
      return { text: t.text, from, to, was: [t] };
    });
  };
  const bar = slots.every((t) => t.time) ? evenBar(rows, slots[0].time![0]) : null;
  if (!bar) return asIs();
  // Акорд разом зі своїми крапками; крапки на початку такту — тиша чи акорд попереднього рядка.
  const runs = slots.filter((t, i) => !i || !isDot(t));
  const inside = [...runs.map((t) => t.time![0]), ...edges].map((t) => t - bar.start).filter((t) => t > 0 && t < bar.ticks);
  const count = Array.from({ length: slots.length * 32 }, (_, i) => i + 1).find((n) => isCleanDivision(n, rows.pulses) && inside.every((t) => (t * n) % bar.ticks === 0));
  if (!count) return asIs();
  const slot = bar.ticks / count;
  return runs.flatMap((t, i) => {
    const from = t.time![0];
    const to = runs[i + 1]?.time![0] ?? bar.start + bar.ticks;
    return Array.from({ length: Math.round((to - from) / slot) }, (_, k) => ({ text: k ? "." : t.text, from: from + k * slot, to: from + (k + 1) * slot, was: k || isDot(t) ? [] : [t] }));
  });
}

/** Поставити записи в рядок після `head`: пробіл — лише між двома акордами (крапки — частина свого) і довкола повторів (`x2`), бо впритул вони не читаються. */
function setRow(head: string, items: readonly Omit<Item, "pos">[], since: number, lead = ""): Spelled {
  let text = head || lead + (items[0]?.text.startsWith("/") ? " " : ""); // «/F#» без відступу — вже структурна примітка
  let named = false; // чи був у цьому такті акорд
  const placed = items.map((item, i) => {
    const before = items[i - 1];
    if (isBar(item)) named = false;
    const gap = before && (isWeightless(item.text) || isWeightless(before.text) || (!isBar(item) && !isDot(item) && named));
    if (gap) text += " ";
    if (!isBar(item) && !isDot(item)) named = true;
    const out = { ...item, pos: text.length };
    text += item.text;
    return out;
  });
  return { text, items: placed, head: head.length, since };
}

/**
 * Обидва рядки заново, коли другий починається з тіку `border`. Попередній
 * міняється лише від такту, де межа була чи є. `null` — так не записати: якийсь
 * рядок уже не читався б як акорди з тактами (описка в акорді, самі крапки).
 * `pickup` — другий рядок вступає ще до `border`: такт перед ним лишається відкритим.
 */
function spellAt(rows: Rows, border: number, pickup = false): RowSpelling | null {
  const { length, holds } = rows;
  const by = border - length;
  const [before, own] = rows.tokens;
  const joined = !!before.length && !isBar(before[before.length - 1]) && !!own.length && !isBar(own[0]);
  // З котрого запису попереднього рядка писати заново: з риски, що відкриває такт із межею.
  const startOf = (i: number) => before.slice(i).find((t) => t.time)?.time![0] ?? length;
  let first = before.length;
  if (by || joined || pickup) do first = before.slice(0, first).map(isBar).lastIndexOf(true); while (first > 0 && startOf(first) > border);
  first = Math.max(first, 0);
  const since = startOf(first);

  // Записи обох рядків поспіль, такт за тактом; риска в кінці одного й на початку другого — одна.
  const items: Omit<Item, "pos">[] = [];
  let slots: Token[] = [];
  const at = (row: 0 | 1) => items[items.length - 1]?.to ?? (row ? length : since);
  const close = () => {
    if (slots.length) items.push(...shortest(rows, slots, at(slots[0].row), [...holds, border]));
    slots = [];
  };
  const tail = before.slice(first);
  [...tail, ...own].forEach((t, i, all) => {
    if (!isBar(t)) return void slots.push(t);
    close();
    if (i > 0 && i === tail.length && isBar(all[i - 1])) return void items[items.length - 1].was.push(t);
    const tick = at(t.row);
    items.push({ text: "|", from: tick, to: tick, was: [t] });
  });
  close();

  const onBorder = items.filter((t) => isBar(t) && t.from === border);
  const side = (t: Omit<Item, "pos">): (0 | 1)[] => {
    if (!isBar(t) || t.from !== border) return [t.from < border ? 0 : 1];
    if (pickup) return [1];
    if (!by) return t.was.map((w) => w.row);
    return onBorder.length === 1 ? [0, 1] : [t === onBorder[0] ? 0 : 1];
  };
  const row = (n: 0 | 1) => items.filter((t) => side(t).includes(n));
  const lead = rows.left && before[first] ? rows.left.chords.slice(0, before[first].start) : "";
  // Перед тактом на межі пробілів рівно стільки, скільки треба складам над ним: їх поставить `layOut`.
  const head = rows.left?.words.trim() || !row(0).length ? lead.trimEnd() : lead;
  const left = by || joined || pickup ? setRow(head, row(0), since) : null;
  const right = setRow("", row(1), 0, pickup ? PICKUP : "");
  const reads = (text: string) => textKind(text) === "chords" && text.includes("|");
  if (!reads(right.text) || (left && !isEmpty(left) && !reads(left.text))) return null;
  return { rows, by, left, right };
}

/** Чи не лишилось у рядку нічого, крім рисок: він своє віддав. */
const isEmpty = ({ text }: Spelled) => !/[^\s|]/.test(text);

/** Звідки може початись рядок `ln`: кожна 1/16 і кожен акорд, а в такті, який інакше не поділити, — лише його слоти. */
const startsOf = (rows: Rows): number[] =>
  [...new Set(rows.tokens.flat().flatMap(({ time, text }) => {
    if (!time) return [];
    const bar = evenBar(rows, time[0]);
    if (!bar) return [time[0]];
    const first = Math.ceil((time[0] - bar.start) / START_GRID);
    const steps = Array.from({ length: Math.ceil((time[1] - time[0]) / START_GRID) }, (_, k) => bar.start + (first + k) * START_GRID);
    return [...(text === "." ? [] : [time[0]]), ...steps.filter((t) => t < time[1])];
  }))].sort((a, b) => a - b);

/** Звідки починаються акорди обох рядків — і тиша на початку такту. Крапки, що тягнуть акорд, не рахуються. */
const chordTicks = (rows: Rows): number[] => {
  const all = rows.tokens.flat();
  return all.flatMap((t, i) => (t.time && (!isDot(t) || !i || isBar(all[i - 1])) ? [t.time[0]] : []));
};

/** Скільки тіків перед рядком `ln` вільні: у рядку `prev` співають до тіку `busy`, а далі рядок `ln` може вступити. */
export function roomAtEnd(song: Song, prev: number, ln: number, busy: number): number {
  const { length, ...rows } = rowsToSpell(song, prev, ln);
  const entries = [busy, ...startsOf({ ...rows, length }).filter((t) => t > busy)].filter((t) => t < length);
  const entry = entries.find((t) => spellRows(song, prev, ln, [t - length], busy));
  return entry === undefined ? 0 : length - entry;
}

/**
 * Рядок `ln` і попередній `prev` (−1 — немає), коли склади рядка `ln` звучать о
 * `times` (тіки цього рядка; менше за 0 — ще в попередньому), а в `prev` співають
 * до тіку `busy` і останній склад починають о `last`. Рядок починається з акорду,
 * що стоїть над його першим складом (`chordsNearest`). `null` — найкоротше й не
 * запишеш: лишити, як є.
 */
export function spellRows(song: Song, prev: number, ln: number, times: readonly number[], busy: number, last?: number): RowSpelling | null {
  const rows = rowsToSpell(song, prev, ln);
  const [start] = times;
  const entry = rows.length + start;
  const chords = chordTicks(rows);
  const sung = [...(last === undefined ? [] : [last]), ...times.map((t) => rows.length + t)];
  const over = chordsNearest(sung, [...chords, Infinity].map((tick) => ({ tick, col: 0 }))).map((n) => chords[n]);
  const first = over[sung.length - times.length];
  const under = chords.filter((t) => t <= entry).pop();
  const next = chords.find((t) => t > entry);
  const timed = rows.left && chordSpans(rows.left.chords, barsOf(song)[prev]);
  // Вступив рівно посеред акорду: той і так лишиться вгорі, а наступний стає над цим складом, якщо другий не ближчий.
  const even = timed && under !== undefined && next !== undefined && next - entry === entry - under && !(rows.length + times[1] - next < next - entry);
  // Перший склад випередив акорд — рядок починається з того акорду.
  const early = first > entry || even ? spellAt(rows, even ? next : first) : null;
  if (early) return early;
  // Рядок зі словами віддати всі свої акорди не може: без них його слова лишились би без часу.
  const least = prev >= 0 && lineAt(song, prev).words.trim() ? Math.max(busy, 1) : busy;
  // Акорд ближчий до останнього складу попереднього рядка — він там і лишається, якщо цьому є з чого початись.
  const taken = last !== undefined && over[0] === under && last < under! && next !== undefined;
  // Рядку дістається половина акорду чи менше — той лишається вгорі, а рядок починається затактом (`SONG-200`, ADR-0041).
  const late = under !== undefined && next !== undefined && 2 * (next - entry) <= next - under;
  const own = () => (under !== undefined && under >= least && !taken ? spellAt(rows, under) : null);
  const kept = late ? null : own();
  if (kept) return kept;
  const pickup = timed && under !== undefined && (under < least || taken || late) && next !== undefined ? spellAt(rows, next, true) : null;
  if (pickup) return pickup;
  const only = late ? own() : null; // нагорі дописати нікуди
  if (only) return only;
  // Більше в рядку акордів немає чи верхній набрано довільно — рядок починається з крапок.
  for (const border of startsOf(rows).filter((t) => t >= (start < 0 ? least : rows.length) && t <= entry).reverse()) {
    const spelled = spellAt(rows, border);
    if (spelled) return spelled;
  }
  return null;
}

/** Розсунути запис: `pads` — скільки пробілів вставити перед яким символом, зліва направо. */
export function padded(row: Spelled, pads: readonly Pad[]): Spelled {
  const shift = (pos: number) => pos + pads.reduce((sum, p) => sum + (p.at <= pos ? p.add : 0), 0);
  let text = row.text;
  for (const { at, add } of [...pads].reverse()) text = text.slice(0, at) + " ".repeat(add) + text.slice(at);
  return { ...row, text, head: Math.min(row.head, ...pads.map((p) => p.at)), items: row.items.map((t) => ({ ...t, pos: shift(t.pos) })) };
}

/**
 * Записати обидва рядки. Акорди й риски, що лишились у своєму рядку, — ті самі
 * символи (за них тримаються час складів і примітки), міняється лише те, що між
 * ними. Викликати в транзакції.
 */
export function writeRows(song: Song, { rows, by, left, right }: RowSpelling) {
  const cur = rows.right;
  const bars = barsOf(song);
  const was: [LineBars, LineBars] = [rows.left ? bars[rows.prev] : { ...bars[rows.ln], ticks: 0, parts: [] }, bars[rows.ln]];
  if (right.text === cur.chords && (!left || left.text === rows.left?.chords)) return;

  const carry = carryNotes(song);
  const old = { left: rows.left?.first ?? -1, right: cur.first };
  let split = 0;
  if (left && !rows.left) {
    split = right.items.flatMap((t) => t.was)[0].start;
    splitLine(song, { line: cur.first, offset: split });
  }
  const now = { left: rows.left?.first ?? cur.first, right: cur.first + (split ? 1 : 0) };
  /** Чи стоїть запис там само, де й стояв, — тим самим символом. */
  const stays = (t: Token, side: 0 | 1) => (split ? (side ? t.start >= split : t.start < split) : t.row === side);
  const write = (row: Spelled, side: 0 | 1, tl: number, shift: number) => {
    const kept = row.items.flatMap((t) => t.was.filter((w) => stays(w, side)).map((w) => ({ from: w.start - shift, to: t.pos, len: t.text.length })));
    let [end, to]: [number, number | undefined] = [row.text.length, undefined];
    for (const k of kept.reverse()) {
      replaceIn(song, tl, row.text.slice(k.to + k.len, end), k.from + k.len, to);
      [end, to] = [k.to, k.from];
    }
    replaceIn(song, tl, row.text.slice(row.head, end), row.head, to);
  };
  write(right, 1, now.right, split);
  if (left) write(left, 0, now.left, 0);

  carry(({ line, offset }: Pos, end) => {
    const token = line === old.left ? edgeToken(rows.tokens[0], offset, end) : line === old.right ? edgeToken(rows.tokens[1], offset, end) : undefined;
    if (!token) return null;
    const both = [left, right].flatMap((row, side) => (row?.items ?? []).map((item) => ({ item, side: side as 0 | 1 })));
    // Риска на межі стоїть в обох рядках: позначене до неї — у першому, після — в другому, щоб не чіпляти сусіднього.
    const found = both.filter(({ item }) => (isDot(token) && token.time ? !isBar(item) && (end ? item.to === token.time[1] : item.from === token.time[0]) && item.to > item.from : item.was.includes(token)));
    const hit = end ? found[0] : found[found.length - 1];
    // Акорд, що нікуди не переїхав, — той самий символ: позначка на ньому й так.
    if (!hit || (!isDot(token) && stays(token, hit.side))) return null;
    const inner = end ? (isDot(token) ? hit.item.text.length : Math.min(offset, token.end) - token.start) : isDot(token) ? 0 : Math.max(offset - token.start, 0);
    return { line: hit.side ? now.right : now.left, offset: hit.item.pos + inner };
  });

  if (!by) return;
  const line = textLine(song, now.left).line;
  const upper = rows.left?.line ?? line;
  movePlansBorder(song, upper, cur.line, was[0].ticks, by);
  moveStaffBorder(song, [upper, cur.line], was, by);
  if (!left || !isEmpty(left)) return;
  if (now.right === now.left + 1) mergeEmpty(song, now.left);
  else if (now.left) removeLine(song, now.left);
  else replaceIn(song, 0, "");
}

/** Рядок акордів `tl` віддав усе рядкові під ним — прибрати його маркер. */
function mergeEmpty(song: Song, tl: number) {
  replaceIn(song, tl, "");
  mergeLine(song, tl + 1);
}
