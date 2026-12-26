/**
 * Знак складу — `·` чи `•` у слові (`SONG-189`): «Не·бе·са». Ставить його лише
 * людина, і саме він (та `___`) ділить слово на кроки вокалу (`syllables.ts`).
 *
 * Знак займає колонку, а аркуш моноширинний, тож разом із ним стоїть пробіл у
 * рядку акордів на тому самому місці: поставили знак — пробіл з'явився, прибрали
 * — зник (`followCuts`). У читанні сховано обидва (`hiddenCuts`), і акорди
 * лишаються над своїми складами. Часу пробіл не змінює.
 *
 *   правка   | Am  . . . | F     читання   | Am . . . | F
 *            Не·беса                       Небеса
 */
import * as Y from "yjs";
import { memoOnDoc } from "./memo";
import { textLines, textLinesOf } from "./read";
import type { Song } from "./song";
import { replaceIn } from "./write";

/** Знак стоїть одразу за літерою (чи за `___` слова); сам по собі `•` — звичайний символ. */
const CUTS = /([\p{L}\p{M}'’ʼ`‘_])([·•]+)/gu;

/** Місця знаків складу в рядку слів. */
export const cutsOf = (words: string): number[] =>
  Array.from(words.matchAll(CUTS), (m) => Array.from(m[2], (_, i) => m.index + m[1].length + i)).flat();

/**
 * Пробіл рядка акордів, що відповідає місцю `col` слів, — на ньому чи перший
 * далі; `null` — праворуч акордів немає. Останній пробіл між двома записами не
 * чіпати: акорди злиплися б.
 */
function spaceOver(chords: string, col: number, taken: readonly number[] = []): number | null {
  for (const m of chords.trimEnd().matchAll(/\s+/g)) {
    const [a, b] = [m.index, m.index + m[0].length];
    if (b <= col) continue;
    const free = Array.from(m[0], (_, i) => a + i).filter((i) => !taken.includes(i));
    const needed = a > 0 && chords[a - 1] !== "|" && chords[b] !== "|" ? 1 : 0;
    if (free.length > needed) return free.find((i) => i >= col) ?? free[free.length - 1];
  }
  return null;
}

/** Рядок акордів з пробілом на місці `col`; посеред запису — одразу за ним, праворуч порожньо — як був. */
function withSpace(chords: string, col: number): string {
  const end = chords.trimEnd().length;
  const inside = (i: number) => i > 0 && !/[\s|]/.test(chords[i - 1]) && !/[\s|]/.test(chords[i]);
  let at = col;
  while (at < end && inside(at)) at++;
  return at < end ? `${chords.slice(0, at)} ${chords.slice(at)}` : chords;
}

/**
 * Рядок слів `tl` щойно змінився з `was`: якщо лише знаками складу, рядок акордів
 * над ним отримує чи віддає по пробілу на тих самих місцях.
 */
export function followCuts(song: Song, tl: number, was: string) {
  const [above, line] = [textLines(song)[tl - 1], textLines(song)[tl]];
  if (line?.kind !== "words" || above?.kind !== "chords") return;
  const now = line.text;
  const [before, after] = [new Set(cutsOf(was)), new Set(cutsOf(now))];
  const letters = (text: string, cuts: Set<number>) => [...text.split("").filter((_, i) => !cuts.has(i))].join("");
  if (before.size === after.size || letters(was, before) !== letters(now, after)) return;
  let chords = above.text;
  for (let i = 0, j = 0; i < was.length || j < now.length; ) {
    const [gone, added] = [before.has(i), after.has(j)];
    if (gone && !added) {
      const at = spaceOver(chords, j);
      if (at !== null) chords = chords.slice(0, at) + chords.slice(at + 1);
      i++;
    } else if (added && !gone) chords = withSpace(chords, j++);
    else [i, j] = [i + 1, j + 1];
  }
  replaceIn(song, tl - 1, chords);
}

export type Chars = [number, number];
const each = (at: readonly number[]): Chars[] => at.map((i) => [i, i + 1]);

/** Що сховати в читанні, за номером рядка тексту: знаки складів і по пробілу акордів над кожним. */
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
