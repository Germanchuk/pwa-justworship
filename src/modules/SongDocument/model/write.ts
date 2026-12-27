/** Правки тексту рядка без правил — цеглинки, з яких складені правила (`rules/`). */
import { textLine } from "./read";
import { Pos, Song } from "./song";

/** Вставлене з пробілом — уже інше слово, тож позначки складу (`sung.ts`) з місця, куди лягло, не бере; решта — бере. */
export function insertIn(song: Song, at: Pos, text: string) {
  song.text.insert(textLine(song, at.line).at + 1 + at.offset, text, /\s/.test(text) ? {} : undefined);
}

export function eraseIn(song: Song, ln: number, from: number, to: number) {
  if (to > from) song.text.delete(textLine(song, ln).at + 1 + from, to - from);
}

/**
 * Замінити текст рядка тексту `ln` (чи його символи `[from, to)`) на `text` — лише
 * різницю: спільний початок і кінець лишаються на місці, тож позначки приміток
 * на них не зсуваються.
 */
export function replaceIn(song: Song, ln: number, text: string, from = 0, to?: number) {
  const old = textLine(song, ln).text.slice(from, to);
  let a = 0;
  while (a < old.length && a < text.length && old[a] === text[a]) a++;
  let b = 0;
  while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
  eraseIn(song, ln, from + a, from + old.length - b);
  if (text.length - b > a) insertIn(song, { line: ln, offset: from + a }, text.slice(a, text.length - b));
}

/**
 * Прибрати рядок тексту цілком — маркер (а з ним доріжки й примітки) і текст.
 * Що хтось у цю мить дописує в нього, лишається — в кінці попереднього
 * рядка. Рядок №0 не прибирається: на ньому тримається початок тексту.
 */
export function removeLine(song: Song, ln: number) {
  if (ln === 0) throw new Error("songModel: рядок №0 не прибирається");
  const { at, text } = textLine(song, ln);
  song.text.delete(at, 1 + text.length);
}
