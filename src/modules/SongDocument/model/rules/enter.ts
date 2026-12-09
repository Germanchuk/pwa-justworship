/** Enter — розрізати рядок тексту. */
import { splitPlans } from "../dynamics";
import { allLanes } from "../lanes";
import { movableNotes, moveWordsNote } from "../notes/move";
import { textLine } from "../read";
import { newLine, Pos, Song } from "../song";

/**
 * Enter — новий маркер на місці курсора: хвіст тексту стає новим рядком без
 * жодного копіювання; доріжки й примітки лишаються першій частині. Примітка,
 * уся на хвості, переїжджає з ним. Задуми динаміки, що йшли до кінця рядка,
 * тягнуться й на нову частину (`splitPlans`).
 *
 * На самому початку непорожнього рядка він увесь їде вниз: новий порожній
 * маркер стає **перед** поточним, тож доріжки, примітки й динаміка лишаються
 * з рядком, а над ним — порожній рядок.
 *
 * Викликати в транзакції; повертає, де після правки курсор.
 */
export function splitLine(song: Song, at: Pos): Pos {
  const { line, at: marker, text } = textLine(song, at.line);
  const next = newLine(allLanes(song.doc));
  if (at.offset === 0 && text.length > 0) {
    song.text.insertEmbed(marker, next);
    return { line: at.line + 1, offset: 0 };
  }
  const moving = movableNotes(song, at.line).filter(({ at: m }) => m && (m.line > at.line || m.from >= at.offset));
  song.text.insertEmbed(marker + 1 + at.offset, next);
  moving.forEach(({ note }) => moveWordsNote(line, next, note));
  splitPlans(song, line, next);
  return { line: at.line + 1, offset: 0 };
}
