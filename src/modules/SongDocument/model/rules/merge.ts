/** Склеювання рядків тексту: Backspace на початку рядка і Delete у його кінці. */
import { mergePlans } from "../dynamics";
import { movableNotes, moveWordsNote } from "../notes/move";
import { rowOfText, textLine, textLines } from "../read";
import type { Pos, Song } from "../song";

/**
 * Склеїти рядок тексту `ln` з попереднім — видалити його маркер: текст сам
 * стає текстом попереднього, примітки переїжджають. Доріжки й довжина
 * маркера, що зник, губляться (ADR-0013); задуми, якщо обидва рядки — один
 * рядок пісні (акорди над словами), переходять на маркер, що лишився.
 *
 * Попередній рядок порожній — прибрати лише його маркер: рядок піднімається
 * цілком, нічого не губиться (обернене до Enter на початку). Крім рядка №0:
 * те, що в нього в цю мить друкують, лишилось би перед першим маркером.
 */
export function mergeLine(song: Song, ln: number): Pos {
  const prev = textLine(song, ln - 1);
  const cur = textLine(song, ln);
  if (ln - 1 > 0 && prev.kind === "empty") {
    mergePlans(song, cur.line, prev.line, 0);
    song.text.delete(prev.at, 1);
    return { line: ln - 1, offset: 0 };
  }
  if (rowOfText(song, ln) === rowOfText(song, ln - 1)) mergePlans(song, prev.line, cur.line, 0);
  movableNotes(song, ln).forEach(({ note }) => moveWordsNote(cur.line, prev.line, note));
  song.text.delete(cur.at, 1);
  return { line: ln - 1, offset: prev.text.length };
}

/** Backspace на початку рядка — склеїти з попереднім. */
export function backspaceAtLineStart(song: Song, at: Pos): Pos | null {
  return at.offset === 0 && at.line > 0 ? mergeLine(song, at.line) : null;
}

/** Delete у кінці рядка — приєднати наступний. */
export function deleteAtLineEnd(song: Song, at: Pos): Pos | null {
  if (at.line >= textLines(song).length - 1) return null;
  return mergeLine(song, at.line + 1);
}
