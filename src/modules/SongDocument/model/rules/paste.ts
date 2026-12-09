/** Вставка простого тексту з буфера — зі свого редактора чи ззовні. */
import type { Pos, Song } from "../song";
import { splitLine } from "./enter";
import { insertText } from "./slash";

/**
 * Вставка — як набір: рядки тексту лягають так, ніби їх надрукували з Enter
 * між ними (ADR-0013). Вид кожного рядка визначається сам; доріжок і
 * приміток вставка не створює.
 */
export function insertPlainText(song: Song, at: Pos, pasted: string): Pos {
  return pasted.split(/\r?\n/).reduce<Pos>((pos, piece, i) => {
    const here = i > 0 ? splitLine(song, pos) : pos;
    return piece ? insertText(song, here, piece) ?? here : here;
  }, at);
}
