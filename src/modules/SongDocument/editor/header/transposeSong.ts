/**
 * Змінити тональність пісні з перетонуванням усіх рядків акордів. Міняються
 * лише змінені акорди, кожен на своєму місці. Примітки на акордах лишаються на
 * своїх тактах (`KEY-21`): позиція примітки прив'язана до символів, а
 * замінений акорд — це нові символи, тож межі приміток рядка перераховуються
 * через правки й прив'язуються наново.
 */
import { chordEdits, type ChordEdit } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/transposeChords";
import type { SongKeyValue } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/model";
import { metaMapOf, notesOf, Song, textLines, type Line } from "../../model";
import { isTimeRange, rel, resolveText, type NoteRecord, type TextAt } from "../../model/notes/marks";

/** Де опиниться символ `offset` після правок (`edits` — справа наліво, як їх дає `chordEdits`). */
function shiftOffset(offset: number, edits: readonly ChordEdit[]) {
  let out = offset;
  for (const e of edits) {
    if (offset >= e.end) out += e.text.length - (e.end - e.start);
    else if (offset > e.start) out = e.start + Math.min(offset - e.start, e.text.length) + (out - offset);
  }
  return out;
}

export function transposeSong(song: Song, fromKey: string, toKey: string) {
  if (fromKey === toKey) return;
  song.doc.transact(() => {
    // Примітки до тексту з тим, що вони зараз позначають, — до правок.
    const notes: { holder: Line; note: NoteRecord; at: TextAt | null }[] = textLines(song).flatMap((t) =>
      Array.from(notesOf(t.line, "words")?.values() ?? [], (note) => ({ holder: t.line, note, at: isTimeRange(note) ? null : resolveText(song, note) })),
    );
    // Знизу вгору — місця рядків вище лишаються чинними.
    [...textLines(song).entries()].reverse().forEach(([tl, t]) => {
      if (t.kind !== "chords") return;
      const edits = chordEdits(t.text, fromKey as SongKeyValue, toKey as SongKeyValue);
      if (!edits.length) return;
      const base = t.at + 1;
      // Правки йдуть справа наліво — офсети решти лишаються чинними.
      for (const edit of edits) {
        song.text.delete(base + edit.start, edit.end - edit.start);
        song.text.insert(base + edit.start, edit.text);
      }
      for (const { holder, note, at } of notes) {
        if (!at || at.line !== tl) continue; // позначене зникло ще до транспонування — лишаємо як є
        const from = shiftOffset(at.from, edits);
        const to = shiftOffset(at.to, edits);
        notesOf(holder, "words").set(note.id, { ...note, anchor: rel(song.text, base + from, 0), focus: rel(song.text, base + to, -1) });
      }
    });
    metaMapOf(song.doc).set("key", toKey);
  });
}
