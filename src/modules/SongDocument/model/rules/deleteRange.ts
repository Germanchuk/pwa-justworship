/** Видалення виділеного через кілька рядків тексту. */
import { textLine } from "../read";
import { CanEdit, Pos, Song } from "../song";
import { eraseIn, removeLine } from "../write";
import { mergeLine } from "./merge";

/**
 * Стерти діапазон — як у звичайному тексті: стирається все між кінцями,
 * рядки між ними зникають, останній рядок вливається в перший. Чого учасник
 * не бачить (сховані рядки, `SONG-63`), те не стирається; тоді рядки й не
 * склеюються.
 */
export function deleteRange(song: Song, a: Pos, b: Pos, canEdit: CanEdit): Pos {
  const [start, end] = a.line - b.line || a.offset - b.offset ? (a.line < b.line || (a.line === b.line && a.offset <= b.offset) ? [a, b] : [b, a]) : [a, b];
  if (start.line === end.line) {
    eraseIn(song, start.line, start.offset, end.offset);
    return start;
  }
  let merge = true;
  // Від кінця до початку, щоб номери ще не стертого лишались чинними.
  eraseIn(song, end.line, 0, end.offset);
  for (let ln = end.line - 1; ln > start.line; ln--) {
    if (canEdit(ln)) removeLine(song, ln);
    else merge = false;
  }
  eraseIn(song, start.line, start.offset, textLine(song, start.line).text.length);
  return merge ? mergeLine(song, start.line + 1) : start;
}
