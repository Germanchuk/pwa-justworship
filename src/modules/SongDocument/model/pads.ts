/**
 * `_` у словах (`SONG-177`, `SONG-189`). Один між літерами ділить слово на
 * склади — кроки вокалу: «Не_бе_са»; кілька поспіль розтягують склад: «Ім___ʼя».
 *
 * `_` займає колонку, а аркуш моноширинний, тож буквально над кожним новим
 * стоїть новий пробіл у рядку акордів: слова праворуч зсунулись — акорди з ними.
 * Прибрали `_` — зник і пробіл (`followPads`). Часу пробіл не змінює.
 *
 * У читанні поділ сховано разом з його пробілом (`hiddenCuts`), розтягнуте видно:
 *
 *   правка   |  Am  . . . | F     читання   | Am . . . | F
 *            Не_бе_са                       Небеса
 */
import * as Y from "yjs";
import { memoOnDoc } from "./memo";
import { textLines, textLinesOf } from "./read";
import type { Song, TextLine } from "./song";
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

/** Символ запису рядка акордів (акорд, крапка), а не проміжок чи риска. */
const inToken = (char: string | undefined) => !!char && !/[\s|]/.test(char);

/** Місце над стовпчиком `col` слів; посеред запису — одразу за ним, щоб акорд лишився цілим; `null` — праворуч акордів немає. */
function placeOver(chords: string, col: number): number | null {
  const end = chords.trimEnd().length;
  let at = col;
  while (at < end && inToken(chords[at - 1]) && inToken(chords[at])) at++;
  return at < end ? at : null;
}

/** Пробіл над стовпчиком `col`, крім уже зайнятих `taken`. `null` — там не пробіл або він останній між двома записами: без нього вони злиплися б. */
function spaceOver(chords: string, col: number, taken: readonly number[] = []): number | null {
  let at = placeOver(chords, col);
  if (at === null) return null;
  while (taken.includes(at)) at++;
  if (chords[at] !== " ") return null;
  let [a, b] = [at, at];
  while (chords[a - 1] === " ") a--;
  while (chords[b] === " ") b++;
  const needed = inToken(chords[a - 1]) && inToken(chords[b]) ? 1 : 0;
  return b - a - taken.filter((i) => i >= a && i < b).length > needed ? at : null;
}

/** Рядок акордів, який рухають `_` слів під ним; над словами не акорди — рухати нічого. */
function chordsOver(song: Song, line: TextLine | undefined) {
  if (line?.kind !== "chords") return null;
  let { text } = line;
  const start = line.at + 1;
  return {
    add(col: number) {
      const at = placeOver(text, col);
      if (at === null) return;
      song.text.insert(start + at, " ");
      text = `${text.slice(0, at)} ${text.slice(at)}`;
    },
    drop(col: number) {
      const at = spaceOver(text, col);
      if (at === null) return;
      song.text.delete(start + at, 1);
      text = text.slice(0, at) + text.slice(at + 1);
    },
  };
}

/** Рядок слів `tl` щойно змінився з `was`: над кожним новим `_` — пробіл в акордах, над прибраним — його більше немає. */
export function followPads(song: Song, tl: number, was: string) {
  const { kind, text: now } = textLines(song)[tl];
  if (kind !== "words" && kind !== "empty") return;
  let a = 0;
  while (a < was.length && a < now.length && was[a] === now[a]) a++;
  let b = 0;
  while (b < was.length - a && b < now.length - a && was[was.length - 1 - b] === now[now.length - 1 - b]) b++;
  const [gone, added] = [was.slice(a, was.length - b), now.slice(a, now.length - b)];
  if (!gone.includes("_") && !added.includes("_")) return;
  const chords = chordsOver(song, textLines(song)[tl - 1]);
  if (!chords) return;
  if (gone.replace(/_/g, "") !== added.replace(/_/g, "")) {
    // Змінились і самі слова: `_` старих прибираємо, `_` нових ставимо.
    for (let i = gone.length - 1; i >= 0; i--) if (gone[i] === "_") chords.drop(a + i);
    for (let i = 0; i < added.length; i++) if (added[i] === "_") chords.add(a + i);
    return;
  }
  for (let i = 0, j = 0; i < gone.length || j < added.length; ) {
    if (gone[i] === added[j]) {
      i++;
      j++;
    } else if (gone[i] === "_") {
      chords.drop(a + j);
      i++;
    } else chords.add(a + j++);
  }
}

// ── Уся пісня ──────────────────────────────────────────────────────────────

/** Чи є в пісні слова, які «Поділити на склади» ще поділить. */
export const canDivide = (song: Song): boolean => dividable(song.text);
const dividable = memoOnDoc((text: Y.Text) => textLinesOf(text).some((l) => l.kind === "words" && bordersOf(l.text).length > 0));

/**
 * Поставити `_` між складами в усій пісні; слів, де `_` уже є, не чіпає. Від
 * кінця пісні до початку, а в парі рядків — спершу слова: місця ще не
 * поділеного лишаються чинні.
 */
export function divideWords(song: Song) {
  const lines = textLines(song);
  for (let tl = lines.length - 1; tl >= 0; tl--) {
    if (lines[tl].kind !== "words") continue;
    const cols = bordersOf(lines[tl].text).reverse();
    cols.forEach((col) => song.text.insert(lines[tl].at + 1 + col, "_"));
    const chords = chordsOver(song, lines[tl - 1]);
    cols.forEach((col) => chords?.add(col));
  }
}

// ── Читання ────────────────────────────────────────────────────────────────

const each = (at: readonly number[]): Chars[] => at.map((i) => [i, i + 1]);

/** Що сховати в читанні, за номером рядка тексту: `_` між складами і пробіл акордів над кожним. */
export const hiddenCuts = (song: Song): readonly Chars[][] => hiddenCutsOf(song.text);

const hiddenCutsOf = memoOnDoc((text: Y.Text): Chars[][] => {
  const lines = textLinesOf(text);
  const out: Chars[][] = lines.map(() => []);
  lines.forEach((l, tl) => {
    const cuts = l.kind === "words" ? cutsOf(l.text) : [];
    if (!cuts.length) return;
    out[tl] = each(cuts);
    if (lines[tl - 1]?.kind !== "chords") return;
    const spaces: number[] = [];
    for (const col of cuts) {
      const at = spaceOver(lines[tl - 1].text, col, spaces);
      if (at !== null) spaces.push(at);
    }
    out[tl - 1] = each(spaces.sort((a, b) => a - b));
  });
  return out;
});

/** Текст без проміжків `spans`. */
export const without = (text: string, spans: readonly Chars[]) =>
  spans.length ? text.split("").filter((_, i) => !spans.some(([a, b]) => i >= a && i < b)).join("") : text;
