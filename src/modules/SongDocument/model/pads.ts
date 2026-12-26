/**
 * `_` у словах (`SONG-177`, `SONG-189`). Один між літерами ділить слово на
 * склади — кроки вокалу: «Не_бе_са»; кілька поспіль розтягують склад: «Ім___ʼя».
 *
 * Аркуш моноширинний, тож `_` зсуває слова відносно акордів. Поставлений руками
 * лишається як є: рядок акордів він не змінює ніколи. «Поділити на склади» нічого
 * зсувати не має, тому сама ставить над кожним своїм `_` пробіл в акордах — `PAD`.
 * Часу пробіл не змінює.
 *
 * У читанні такий поділ сховано разом з його пробілом (`hiddenCuts`):
 *
 *   правка   |  Am  . . . | F     читання   | Am . . . | F
 *            Не_бе_са                       Небеса
 */
import * as Y from "yjs";
import { memoOnDoc } from "./memo";
import { textLines, textLinesOf } from "./read";
import type { Song } from "./song";
import { bordersOf } from "./syllables";

/** Символи рядка `[від, до)`. */
export type Chars = [number, number];

/** Усі `_` слів, проміжками поспіль. */
export const padsOf = (words: string): Chars[] => Array.from(words.matchAll(/_+/g), (m) => [m.index, m.index + m[0].length]);

const LETTER = /[\p{L}\p{M}'’ʼ`‘]/u;

/** Місця `_`, що ділять слово на склади: один і між літерами. */
export const cutsOf = (words: string): number[] =>
  padsOf(words).flatMap(([a, b]) => (b - a === 1 && LETTER.test(words[a - 1] ?? "") && LETTER.test(words[b] ?? "") ? [a] : []));

// ── Пробіл над `_` ─────────────────────────────────────────────────────────

/** Пробіл від «Поділити на склади»: нерозривний — завширшки як звичайний, але не сплутати з тим, що набрала людина. */
const PAD = "\u00a0";

/** Символ запису рядка акордів (акорд, крапка), а не проміжок чи риска. */
const inToken = (char: string | undefined) => !!char && !/[\s|]/.test(char);

/** Місце над стовпчиком `col` слів; посеред запису — одразу за ним, щоб акорд лишився цілим; `null` — праворуч акордів немає. */
function placeOver(chords: string, col: number): number | null {
  const end = chords.trimEnd().length;
  let at = col;
  while (at < end && inToken(chords[at - 1]) && inToken(chords[at])) at++;
  return at < end ? at : null;
}

/** Чи злипнуться два записи без пробілу `at`, коли `gone` уже немає. */
function glues(chords: string, at: number, gone: readonly number[]): boolean {
  let [a, b] = [at - 1, at + 1];
  while (gone.includes(a)) a--;
  while (gone.includes(b)) b++;
  return inToken(chords[a]) && inToken(chords[b]);
}

/** Для кожного з `few` — своє місце з `many`, по порядку й разом найближчі. */
function nearest(few: readonly number[], many: readonly number[]): number[] {
  type Pick = { far: number; to: number[] };
  // `row[j]` — найкраще для вже пройдених `few` серед перших `j` місць.
  let row = Array.from({ length: many.length + 1 }, (): Pick => ({ far: 0, to: [] }));
  for (const from of few) {
    const next: Pick[] = [{ far: Infinity, to: [] }];
    many.forEach((to, j) => {
      const far = row[j].far + Math.abs(to - from);
      next.push(far < next[j].far ? { far, to: [...row[j].to, to] } : next[j]);
    });
    row = next;
  }
  return row[many.length].to;
}

/**
 * Поділ від кнопки: `_` і його пробіл в акордах, `[стовпчик слів, стовпчик
 * акордів]`. Після правок рядка пробіл уже не рівно над своїм `_`, тож пари —
 * по порядку й найближчі; `_` без пари поставила людина.
 */
function pairsOf(chords: string, words: string): [number, number][] {
  const pads = chords.includes(PAD) ? Array.from(chords.matchAll(/\u00a0/g), (m) => m.index) : [];
  if (!pads.length) return [];
  const cuts = cutsOf(words);
  // Де пробілові кожного `_` стояти: два під одним довгим акордом — один за одним.
  const places: number[] = [];
  cuts.forEach((col, i) => places.push(Math.max(placeOver(chords, col) ?? col, (places[i - 1] ?? -1) + 1)));
  return pads.length <= cuts.length
    ? nearest(pads, places).map((place, i) => [cuts[places.indexOf(place)], pads[i]])
    : nearest(places, pads).map((pad, i) => [cuts[i], pad]);
}

/** Рядок слів `tl` щойно змінився з `was`: де людина прибрала поділ від кнопки, зникає і його пробіл в акордах. */
export function dropPads(song: Song, tl: number, was: string) {
  const [over, line] = [textLines(song)[tl - 1], textLines(song)[tl]];
  if (over?.kind !== "chords" || (line.kind !== "words" && line.kind !== "empty")) return;
  const now = line.text;
  let a = 0;
  while (a < was.length && a < now.length && was[a] === now[a]) a++;
  let b = 0;
  while (b < was.length - a && b < now.length - a && was[was.length - 1 - b] === now[now.length - 1 - b]) b++;
  const kept = now.slice(a, now.length - b).split("_").length - 1;
  const lost = pairsOf(over.text, was)
    .filter(([cut]) => cut >= a && cut < was.length - b)
    .slice(kept)
    .map(([, pad]) => pad);
  const gone: number[] = [];
  for (const pad of lost.reverse()) {
    song.text.delete(over.at + 1 + pad, 1);
    if (glues(over.text, pad, gone)) song.text.insert(over.at + 1 + pad, " ");
    else gone.push(pad);
  }
}

// ── Уся пісня ──────────────────────────────────────────────────────────────

/** Чи є в пісні слова, які «Поділити на склади» ще поділить. */
export const canDivide = (song: Song): boolean => dividable(song.text);
const dividable = memoOnDoc((text: Y.Text) => textLinesOf(text).some((l) => l.kind === "words" && bordersOf(l.text).length > 0));

/**
 * Поставити `_` між складами в усій пісні й `PAD` буквально над кожним: акорди
 * лишаються над своїми літерами. Слів, де `_` уже є, не чіпає. Від кінця пісні
 * до початку, а в парі рядків — спершу слова: місця ще не поділеного лишаються
 * чинні.
 */
export function divideWords(song: Song) {
  const lines = textLines(song);
  for (let tl = lines.length - 1; tl >= 0; tl--) {
    if (lines[tl].kind !== "words") continue;
    const cols = bordersOf(lines[tl].text).reverse();
    cols.forEach((col) => song.text.insert(lines[tl].at + 1 + col, "_"));
    const over = lines[tl - 1];
    if (over?.kind !== "chords") continue;
    cols.forEach((col) => {
      const at = placeOver(over.text, col);
      if (at !== null) song.text.insert(over.at + 1 + at, PAD);
    });
  }
}

// ── Читання ────────────────────────────────────────────────────────────────

const each = (at: readonly number[]): Chars[] => at.map((i) => [i, i + 1]);

/**
 * Що сховати в читанні, за номером рядка тексту: `_` між складами, який там
 * нічого не зсуне, — у парі з пробілом акордів над ним або там, де праворуч
 * акордів немає. Решта стоїть, як у правці.
 */
export const hiddenCuts = (song: Song): readonly Chars[][] => hiddenCutsOf(song.text);

const hiddenCutsOf = memoOnDoc((text: Y.Text): Chars[][] => {
  const lines = textLinesOf(text);
  const out: Chars[][] = lines.map(() => []);
  lines.forEach((l, tl) => {
    const cuts = l.kind === "words" ? cutsOf(l.text) : [];
    if (!cuts.length) return;
    const chords = lines[tl - 1]?.kind === "chords" ? lines[tl - 1].text : "";
    const hidden = new Set(cuts.filter((col) => placeOver(chords, col) === null));
    const pads: number[] = [];
    for (const [cut, pad] of pairsOf(chords, l.text)) {
      if (glues(chords, pad, pads)) hidden.delete(cut);
      else {
        hidden.add(cut);
        pads.push(pad);
      }
    }
    out[tl] = each(cuts.filter((col) => hidden.has(col)));
    if (pads.length) out[tl - 1] = each(pads);
  });
  return out;
});

/** Текст без проміжків `spans`. */
export const without = (text: string, spans: readonly Chars[]) =>
  spans.length ? text.split("").filter((_, i) => !spans.some(([a, b]) => i >= a && i < b)).join("") : text;
