/** Перенесення записів приміток між маркерами — при Enter і склеюванні. */
import { textLine } from "../read";
import type { Line, Song } from "../song";
import { isTimeRange, NoteRecord, notesOf, resolveText, TextAt } from "./marks";

/** Примітка до тексту рядка тексту з тим, що вона зараз позначає (null — позначене зникло). */
export type MovableNote = { note: NoteRecord; at: TextAt | null };

export function movableNotes(song: Song, tl: number): MovableNote[] {
  return Array.from(notesOf(textLine(song, tl).line, "words")?.values() ?? [], (note) => ({
    note,
    at: isTimeRange(note) ? null : resolveText(song, note),
  }));
}

/** Перенести запис примітки до тексту з маркера `from` у маркер `to` — позиції в спільному тексті лишаються як є. */
export function moveWordsNote(from: Line, to: Line, note: NoteRecord) {
  notesOf(from, "words").delete(note.id);
  notesOf(to, "words").set(note.id, note);
}
