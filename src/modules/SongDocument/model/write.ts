/** Правки тексту рядка без правил — цеглинки, з яких складені правила (`rules/`). */
import { textLine } from "./read";
import { Pos, Song } from "./song";

export function insertIn(song: Song, at: Pos, text: string) {
  song.text.insert(textLine(song, at.line).at + 1 + at.offset, text);
}

export function eraseIn(song: Song, ln: number, from: number, to: number) {
  if (to > from) song.text.delete(textLine(song, ln).at + 1 + from, to - from);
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
