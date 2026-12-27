/** Перенесення приміток між рядками: записів між маркерами — при Enter і склеюванні, позначок — разом із текстом, який переписують. */
import { textLine, textLines } from "../read";
import type { Line, Pos, Song } from "../song";
import { isTimeRange, NoteRecord, notesOf, resolveText, TextAt, textRange, type TextNote } from "./marks";
import { textEnds } from "./time";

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

/** Межі приміток, що тримаються за текст: стерти символ під межею — зсунути чи загубити позначене. `end` — за останнім позначеним. */
export const markedEdges = (song: Song): { at: Pos; end: boolean }[] =>
  textLines(song).flatMap(({ line }) =>
    Array.from(notesOf(line, "words")?.values() ?? []).flatMap((note) => {
      const ends = isTimeRange(note) || note.lead === "time" ? null : textEnds(song, note);
      return ends ? [{ at: ends.a, end: false }, { at: ends.f, end: true }] : [];
    }),
  );

/**
 * Акорди переписують в інший рядок, а це нові символи, тож позначки на них
 * прив'язуються наново. Викликати до правки; повернене — після: `where` каже, де тепер
 * межа позначки, що стояла на місці `at` (`end` — за останнім позначеним символом), `null` — її не чіпали.
 */
export function carryNotes(song: Song): (where: (at: Pos, end: boolean) => Pos | null) => void {
  const was = textLines(song).flatMap(({ line }) =>
    Array.from(notesOf(line, "words")?.values() ?? []).flatMap((note) => {
      const ends = isTimeRange(note) ? null : textEnds(song, note);
      return ends ? [{ holder: line, id: note.id, ends }] : [];
    }),
  );
  return (where) =>
    was.forEach(({ holder, id, ends }) => {
      const [a, f] = [where(ends.a, false), where(ends.f, true)];
      if (!a && !f) return;
      const note = notesOf(holder, "words").get(id) as TextNote;
      const now = textEnds(song, note);
      const [from, to] = [a ?? now?.a, f ?? now?.f];
      // Кінці розійшлись навпаки (позначено хвіст акордів разом зі словами під ними) — позначка лишається на тому, що не рухалось.
      if (!from || !to || from.line > to.line || (from.line === to.line && from.offset >= to.offset)) return;
      notesOf(holder, "words").delete(id);
      notesOf(textLine(song, from.line).line, "words").set(id, { ...note, ...textRange(song, from, to), across: true });
    });
}
