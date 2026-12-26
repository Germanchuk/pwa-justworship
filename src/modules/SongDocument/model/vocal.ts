/**
 * Вокал (ADR-0027, JUS-63): доріжка, де крок — слово або його склад, поділений
 * знаком у словах (`cuts.ts`). Слів вона не копіює: кроки виводяться з рядка
 * слів (`syllables.ts`), а в записі доріжки лежить лише те, що людина сказала
 * про крок:
 *
 *   lanes[id].steps: Y.Map  «client:clock» літери → { t?, len?, midi? }
 *     t    — коли починається, тіки від початку рядка пісні;
 *     len  — скільки тягнеться; без нього — до наступного складу, але не довше цілої ноти;
 *     midi — нота; без неї склад не звучить.
 *   «client:clock#1» — розспів: ще одна нота того самого складу.
 *
 * Ключ — id Yjs самої літери, тож нота йде за своїм складом, хоч би що
 * дописали поруч, розрізали Enter чи склеїли; поділили слово — нота лишається
 * на першому складі; стерли голосну — нота зникла з нею, скасували стирання — повернулась (`keepVocalLetters`).
 *
 * Час рядка, поки його в цій доріжці не правили, — з аркуша (`sheetTimes`) і
 * йде слідом за правками слів та акордів. Перша правка часу записує `t` усім
 * складам рядка: далі він свій. Відкриття пісні нічого не пише.
 */
import * as Y from "yjs";
import { songBars, type LineBars } from "./bars";
import { TICKS } from "./cells";
import { layoutOf, lineKind } from "./read";
import { songOf, type Song } from "./song";
import { syllablesOf, syllableText, type Syllable } from "./syllables";
import { memoOnDoc } from "./memo";

/** Найкоротший крок — 1/32. */
export const MIN_STEP = 12;
/** Скільки склад тягнеться сам, без `len`, — ціла нота: далі зазвичай беруть подих. */
const HOLD = TICKS;
/** Сітки, до яких прилипає час з аркуша: 1/8, 1/16. */
const SHEET_GRIDS = [48, 24];

type Stored = { t?: number; len?: number; midi?: number };
export type VocalSteps = Y.Map<Stored>;

/** Крок: склад або його розспів (`extra`, без тексту). `from`–`to` — тіки рядка пісні `ln`. */
export type VocalStep = { key: string; ln: number; from: number; to: number; text: string; extra: boolean; midi: number | null };

/** Записане в доріжці `id`; `null` — доріжки немає чи вона не вокал. */
export function vocalStepsOf(doc: Y.Doc, id: string): VocalSteps | null {
  const steps = doc.getMap<Y.Map<unknown>>("lanes").get(id)?.get("steps");
  return steps instanceof Y.Map ? (steps as VocalSteps) : null;
}

const allVocalSteps = (doc: Y.Doc): VocalSteps[] => [...doc.getMap("lanes").keys()].flatMap((id) => vocalStepsOf(doc, id) ?? []);

/** Літера кроку — без номера розспіву. */
const letterOf = (key: string) => key.split("#")[0];

// ── Склади пісні ───────────────────────────────────────────────────────────

type Sung = { words: string; syllables: (Syllable & { id: string })[] };

/** Кроки рядків пісні з id їхніх літер, за номером рядка; структурні примітки не співаються. */
const sungLines = memoOnDoc((text: Y.Text): Sung[] => {
  const lines = layoutOf(text).map((l) => ({ at: l.at + 1, words: lineKind(l) === "segment" ? l.words : "" }));
  const found = lines.map(({ words }) => syllablesOf(words));
  const ids = charIds(text, lines.flatMap(({ at }, ln) => found[ln].map((s) => at + s.letter)));
  let i = 0;
  return lines.map(({ words }, ln) => ({ words, syllables: found[ln].map((s) => ({ ...s, id: ids[i++] })) }));
});

/** id літер на місцях `indexes` тексту (за зростанням) — одним проходом. */
function charIds(text: Y.Text, indexes: readonly number[]): string[] {
  const out: string[] = [];
  let pos = 0;
  for (let item = text._start; item && out.length < indexes.length; item = item.right) {
    if (item.deleted || !item.countable) continue;
    for (; out.length < indexes.length && indexes[out.length] < pos + item.length; ) out.push(`${item.id.client}:${item.id.clock + indexes[out.length] - pos}`);
    pos += item.length;
  }
  return out;
}

/** Куди переїхали літери, які повернуло скасування: id із запису → теперішній. Спільне для всіх голосів. */
const movedLetters = (doc: Y.Doc) => doc.getMap<string>("movedLetters");

/**
 * Після undo чи redo: повернута літера має новий id, а з якого старого вона —
 * Yjs пам'ятає лише в себе й до перезавантаження (`redone`). Записати це в
 * документ, інакше нота складу зникла б у решти. Поза історією правок.
 */
export function keepVocalLetters(song: Song) {
  const { doc } = song;
  const moved = movedLetters(doc);
  const found = new Map<string, string>();
  allVocalSteps(doc).forEach((steps) =>
    steps.forEach((_, key) => {
      const letter = letterOf(key);
      const was = moved.get(letter) ?? letter;
      const now = liveId(doc, was);
      if (now && now !== was) found.set(letter, now);
    }),
  );
  if (found.size) doc.transact(() => found.forEach((now, letter) => moved.set(letter, now)), "heal");
}

/** Літера, у яку перетворилась `id` після скасованих стирань; `null` — її немає. */
function liveId(doc: Y.Doc, id: string): string | null {
  let [client, clock] = id.split(":").map(Number);
  while (Y.getState(doc.store, client) > clock) {
    const item = Y.getItem(doc.store, Y.createID(client, clock)) as Y.Item | Y.GC;
    if (!(item instanceof Y.Item)) return null;
    if (!item.redone) return item.deleted ? null : `${client}:${clock}`;
    [client, clock] = [item.redone.client, item.redone.clock + clock - item.id.clock];
  }
  return null;
}

/** Скільки рядків зі словами не мають тактів: часу в них немає, тож і в редакторі їх немає. */
export function untimedLines(song: Song, timeSignature: string): number {
  const bars = songBars(song, timeSignature);
  return sungLines(song.text).filter((l, ln) => l.syllables.length > 0 && !bars[ln].ticks).length;
}

// ── Час з аркуша ───────────────────────────────────────────────────────────

/**
 * Коли починаються склади рядка за аркушем: слова не ширші за акорди —
 * стовпчиками, як вони стоять під акордами; ширші — пропорційно довжині
 * рядка. Далі — на найгрубшу сітку, де склади не злипаються.
 */
function sheetTimes(words: string, { ticks, knots }: LineBars, syllables: readonly Syllable[]): number[] {
  const width = words.trimEnd().length;
  const byColumn = width <= knots[knots.length - 1].char;
  const at = byColumn ? columnTicks(knots, syllables[0].from) : (col: number) => (col / width) * ticks;
  const raw = syllables.map((s) => at(s.from));
  for (const grid of SHEET_GRIDS) {
    const snapped = raw.map((t) => Math.min(Math.round(t / grid) * grid, ticks - grid));
    if (snapped.every((t, i) => t > (snapped[i - 1] ?? -1))) return snapped;
  }
  return spread(raw.map((t) => Math.round(t / MIN_STEP) * MIN_STEP), ticks);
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

/** Часи за зростанням, не тісніше за 1/32 і в межах рядка; не влазить — рівними частками. */
function spread(times: readonly number[], ticks: number): number[] {
  if (times.length * MIN_STEP > ticks) return times.map((_, i) => Math.floor((i * ticks) / times.length));
  const out: number[] = [];
  times.forEach((t, i) => out.push(Math.max(t, i ? out[i - 1] + MIN_STEP : 0)));
  for (let i = out.length - 1, end = ticks; i >= 0; end = out[i--]) out[i] = Math.min(out[i], end - MIN_STEP);
  return out;
}

/** Кроки без часу (`null`) — рівно між сусідами, у яких він є; час, що йде назад, — теж ніби без часу. */
function fillGaps(times: readonly (number | null)[], ticks: number): number[] {
  const known: number[] = [];
  const out = times.map((t) => (t !== null && t > (known[known.length - 1] ?? -1) ? (known.push(t), t) : null));
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== null) continue;
    let next = i;
    while (next < out.length && out[next] === null) next++;
    const [from, to] = [i ? out[i - 1]! : 0, next < out.length ? out[next]! : ticks];
    // Перед першим відомим — від самого початку рядка, інакше — після сусіда.
    const [n, first] = i ? [next - i + 1, 1] : [next, 0];
    for (let k = i; k < next; k++) out[k] = Math.round((from + ((to - from) * (k - i + first)) / n) / MIN_STEP) * MIN_STEP;
  }
  return out as number[];
}

// ── Читання ────────────────────────────────────────────────────────────────

/** Кроки доріжки за номером рядка пісні; рядок без тактів чи без слів — порожньо. */
export const vocalLines = (steps: VocalSteps, timeSignature: string): VocalStep[][] => readLines(steps, timeSignature);

const readLines = memoOnDoc((steps: VocalSteps, timeSignature: string): VocalStep[][] => {
  const song = songOf(steps.doc!);
  const bars = songBars(song, timeSignature);
  const sung = sungLines(song.text);
  const letters = new Set(sung.flatMap((l) => l.syllables.map((s) => s.id)));
  // Записане — за літерою, на якій воно зараз: сам склад (0) і його розспіви за порядком.
  const moved = movedLetters(song.doc);
  const records = new Map<string, { n: number; key: string; at: Stored }[]>();
  steps.forEach((at, key) => {
    const [letter, n = "0"] = key.split("#");
    const id = letters.has(letter) ? letter : moved.get(letter);
    if (!id || !letters.has(id)) return;
    if (!records.has(id)) records.set(id, []);
    records.get(id)!.push({ n: Number(n), key, at });
  });

  return sung.map(({ words, syllables }, ln) => {
    const { ticks } = bars[ln];
    if (!ticks || !syllables.length) return [];
    const all = syllables.flatMap((s, i) => {
      const own = (records.get(s.id) ?? []).sort((a, b) => a.n - b.n);
      const base = own.find((r) => r.n === 0) ?? { key: s.id, at: {} as Stored };
      return [
        { key: base.key, at: base.at, text: syllableText(words, s), syllable: i },
        ...own.filter((r) => r.n > 0).map((r) => ({ key: r.key, at: r.at, text: "", syllable: null })),
      ];
    });
    const own = all.some((s) => s.at.t !== undefined);
    const sheet = own ? [] : sheetTimes(words, bars[ln], syllables);
    const times = spread(fillGaps(all.map((s) => s.at.t ?? (own || s.syllable === null ? null : sheet[s.syllable])), ticks), ticks);
    return all.map(({ key, at, text, syllable }, i) => {
      const [from, next] = [times[i], times[i + 1] ?? ticks];
      return { key, ln, from, to: Math.min(from + (at.len ?? HOLD), next), text, extra: syllable === null, midi: at.midi ?? null };
    });
  });
});

// ── Правки (у транзакції; `line` — кроки рядка з `vocalLines`, `i` — котрий) ─

function put(steps: VocalSteps, key: string, patch: Stored) {
  const next = Object.entries({ ...steps.get(key), ...patch }).filter(([, v]) => v !== undefined);
  if (next.length) steps.set(key, Object.fromEntries(next));
  else steps.delete(key);
}

/** Дати складу ноту; `null` — забрати. */
export const setVocalNote = (steps: VocalSteps, key: string, midi: number | null) => put(steps, key, { midi: midi ?? undefined });

/** Поставити кроки рядка на часи `times`. З першою правкою рядок бере час з аркуша собі: записують усі кроки. */
const place = (steps: VocalSteps, line: readonly VocalStep[], times: readonly number[]) =>
  line.forEach(({ key }, j) => steps.get(key)?.t !== times[j] && put(steps, key, { t: times[j] }));

const timesOf = (line: readonly VocalStep[]) => line.map((s) => s.from);

/** Сусідня поділка сітки `grid` від `tick` у бік `dir`. */
const nextGrid = (tick: number, grid: number, dir: 1 | -1) => (dir > 0 ? Math.floor(tick / grid) + 1 : Math.ceil(tick / grid) - 1) * grid;

/** Часи рядка, коли крок `i` закінчується на `end`: наступні відсуваються, скільки треба, — паузи між ними рух поглинають. */
function pushed(line: readonly VocalStep[], i: number, end: number): number[] {
  const out = timesOf(line);
  for (let j = i + 1, at = end; j < line.length; at = out[j] + line[j].to - line[j].from, j++) out[j] = Math.max(out[j], at);
  return out;
}

/** Скільки місця після кроку `i`: паузи й хвіст рядка — останній крок стискається аж до 1/32. */
const roomAfter = (line: readonly VocalStep[], i: number, ticks: number) =>
  line.slice(i + 1).reduce((room, s, k) => room + s.from - line[i + k].to, ticks - MIN_STEP - line[line.length - 1].from);

/**
 * Крок — на поділку `grid` пізніше чи раніше, і рядок після нього — з ним
 * (`SONG-183`). Пізніше: штовхає наступні, поки є місце; місця немає — коротшає
 * сам. Раніше: тягне за собою все до першої паузи, попередній коротшає. За межі
 * рядка не виходить.
 */
export function moveVocalStep(steps: VocalSteps, line: readonly VocalStep[], i: number, ticks: number, grid: number, dir: 1 | -1) {
  const { key, from, to } = line[i];
  const next = nextGrid(from, grid, dir);
  if (dir < 0) {
    const by = Math.max(next, i ? line[i - 1].from + MIN_STEP : 0) - from;
    if (by >= 0) return;
    const times = timesOf(line);
    times[i] += by;
    for (let j = i + 1; j < line.length && line[j].from === line[j - 1].to; j++) times[j] += by;
    return place(steps, line, times);
  }
  const last = i === line.length - 1;
  const end = to + Math.min(next - from, Math.max(roomAfter(line, i, ticks), 0));
  const t = Math.min(next, (last ? ticks : end) - MIN_STEP);
  if (t <= from) return;
  const times = pushed(line, i, end);
  times[i] = t;
  place(steps, line, times);
  if (!last && steps.get(key)?.len !== undefined) put(steps, key, { len: end - t });
}

/** Кінець кроку — на поділку `grid` далі чи ближче (`SONG-184`). Далі: штовхає наступні, поки є місце. Ближче: лишає паузу, не коротше за 1/32. */
export function stretchVocalStep(steps: VocalSteps, line: readonly VocalStep[], i: number, ticks: number, grid: number, dir: 1 | -1) {
  const { key, from, to } = line[i];
  const last = i === line.length - 1;
  const step = nextGrid(to, grid, dir) - to;
  const by = dir > 0 ? Math.min(step, last ? ticks - to : roomAfter(line, i, ticks)) : Math.max(step, from + MIN_STEP - to);
  if (by * dir <= 0) return;
  const end = to + by;
  const times = pushed(line, i, end);
  place(steps, line, times);
  put(steps, key, { len: end === Math.min(times[i + 1] ?? ticks, from + HOLD) ? undefined : end - from });
}

/** Розспів: друга половина кроку — окрема нота того самого складу. Повертає ключ нової; крок закороткий — `null`. */
export function splitVocalStep(steps: VocalSteps, line: readonly VocalStep[], i: number): string | null {
  const { key, from, to, midi } = line[i];
  const half = Math.round((to - from) / 2 / MIN_STEP) * MIN_STEP;
  if (half < MIN_STEP || to - from - half < MIN_STEP) return null;
  const [letter, n = "0"] = key.split("#");
  const after = line[i + 1]?.extra ? Number(line[i + 1].key.split("#")[1]) : Number(n) + 2;
  const added = `${letter}#${(Number(n) + after) / 2}`;
  const { len } = steps.get(key) ?? {};
  place(steps, line, timesOf(line));
  put(steps, key, { len: undefined });
  steps.set(added, { t: from + half, ...(len && { len: to - from - half }), ...(midi !== null && { midi }) });
  return added;
}

/** Прибрати розспів: склад знову тягнеться далі. */
export const removeVocalExtra = (steps: VocalSteps, key: string) => steps.delete(key);

/** Повернути рядку час з аркуша; ноти лишаються. */
export const resetVocalTime = (steps: VocalSteps, line: readonly VocalStep[]) => line.forEach(({ key }) => put(steps, key, { t: undefined, len: undefined }));

/** Чи рядок уже має свій час, а не з аркуша. */
export const hasOwnTime = (steps: VocalSteps, line: readonly VocalStep[]) => line.some(({ key }) => steps.get(key)?.t !== undefined);

/** Записи нової вокальної доріжки: ритм (без нот) доріжки `from` — далі в кожної свій. */
export function newVocalSteps(from: VocalSteps | null): VocalSteps {
  const steps = new Y.Map<Stored>();
  from?.forEach(({ t, len }, key) => t !== undefined && steps.set(key, { t, ...(len && { len }) }));
  return steps;
}

/** Зсунути ноти всіх вокальних доріжок на `semitones` — разом із тональністю пісні. */
export function shiftVocals(song: Song, semitones: number) {
  allVocalSteps(song.doc).forEach((steps) => steps.forEach(({ midi }, key) => midi !== undefined && put(steps, key, { midi: midi + semitones })));
}
