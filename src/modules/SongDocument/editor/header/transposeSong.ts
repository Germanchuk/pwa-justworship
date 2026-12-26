/**
 * Змінити тональність пісні з перетонуванням усіх рядків акордів. Міняються
 * лише змінені акорди, кожен на своєму місці. Примітки на акордах лишаються на
 * своїх тактах (`KEY-21`): позиція примітки прив'язана до символів, а
 * замінений акорд — це нові символи, тож межі приміток рядка перераховуються
 * через правки й прив'язуються наново. Примітка крізь рядки (ADR-0022) —
 * лише та межа, що в цьому рядку. Ноти вокалу їдуть разом з акордами — у той
 * бік, куди ближче (`KEY-22`), а склади лишаються під своїми акордами.
 */
import { chordEdits, type ChordEdit } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/transposeChords";
import type { SongKeyValue } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/model";
import { holdSungTime, metaMapOf, notesOf, shiftVocals, Song, textLines, type Line } from "../../model";
import { isTimeRange, rel, type NoteRecord, type TextNote } from "../../model/notes/marks";
import { textEnds } from "../../model/notes/time";

/** Де опиниться символ `offset` після правок (`edits` — справа наліво, як їх дає `chordEdits`). */
function shiftOffset(offset: number, edits: readonly ChordEdit[]) {
  let out = offset;
  for (const e of edits) {
    if (offset >= e.end) out += e.text.length - (e.end - e.start);
    else if (offset > e.start) out = e.start + Math.min(offset - e.start, e.text.length) + (out - offset);
  }
  return out;
}

const KEYS: readonly SongKeyValue[] = ["C", "Csharp", "D", "Dsharp", "E", "F", "Fsharp", "G", "Gsharp", "A", "Asharp", "B"];

/** Півтонів від тональності до тональності найближчим шляхом; тритон — туди вгору, назад униз, щоб ноти вернулись на місце. */
export function keyShift(fromKey: string, toKey: string): number {
  const [from, to] = [fromKey, toKey].map((k) => KEYS.indexOf(k.replace("#", "sharp") as SongKeyValue));
  if (from < 0 || to < 0) return 0;
  const up = (to - from + 12) % 12;
  return up > 6 || (up === 6 && to < from) ? up - 12 : up;
}

export function transposeSong(song: Song, fromKey: string, toKey: string) {
  if (fromKey === toKey) return;
  song.doc.transact(() => {
    const layAgain = holdSungTime(song);
    // Примітки до тексту з межами того, що вони зараз позначають, — до правок.
    const notes = textLines(song).flatMap((t) =>
      Array.from(notesOf(t.line, "words")?.values() ?? [], (note: NoteRecord) => ({ holder: t.line as Line, id: note.id, ends: isTimeRange(note) ? null : textEnds(song, note as TextNote) })),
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
      for (const { holder, id, ends } of notes) {
        // Позначене зникло ще до транспонування — лишаємо як є.
        const [hitA, hitF] = [ends?.a.line === tl, ends?.f.line === tl];
        if (!ends || (!hitA && !hitF)) continue;
        const map = notesOf(holder, "words");
        const cur = map.get(id);
        if (!cur) continue;
        map.set(id, {
          ...cur,
          ...(hitA && { anchor: rel(song.text, base + shiftOffset(ends.a.offset, edits), 0) }),
          ...(hitF && { focus: rel(song.text, base + shiftOffset(ends.f.offset, edits), -1) }),
        });
      }
    });
    layAgain();
    shiftVocals(song, keyShift(fromKey, toKey));
    metaMapOf(song.doc).set("key", toKey);
  });
}
