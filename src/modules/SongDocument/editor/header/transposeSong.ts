/**
 * Змінити тональність пісні з перетонуванням усіх рядків акордів. Кожен акорд
 * лишається над своєю літерою (`KEY-23`), хоч назви й міняють довжину: пробіли
 * після них рівняє `keepOver`. Примітки на акордах лишаються на
 * своїх тактах (`KEY-21`): позиція примітки прив'язана до символів, а
 * замінений акорд — це нові символи, тож межі приміток рядка перераховуються
 * через правки й прив'язуються наново. Примітка крізь рядки (ADR-0022) —
 * лише та межа, що в цьому рядку. Ноти вокалу їдуть разом з акордами — у той
 * бік, куди ближче (`KEY-22`), а час складів — той самий (`SONG-192`).
 */
import { chordEdits, type ChordEdit } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/transposeChords";
import type { SongKeyValue } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/model";
import { tokenizeChordLine } from "#modules/SingleSong/services/songChords/chordLineToProgressionMapWithKeys";
import { holdSungTime, insertIn, metaMapOf, notesOf, shiftVocals, Song, textLines, type Line } from "../../model";
import { isTimeRange, rel, type NoteRecord, type TextNote } from "../../model/notes/marks";
import { textEnds } from "../../model/notes/time";
import { APOSTROPHE } from "../../model/syllables";

/**
 * Правки акордів `edits` разом із пробілами, які лишають кожен наступний акорд
 * над тією самою літерою слів (`KEY-23`). Назва подовшала — забирає зайві
 * пробіли після себе; їх немає — на той самий символ розсуваються й слова:
 * пробілом між словами, а посеред слова — `_`. Покоротшала — після неї пробіл.
 *
 *   C G      →   C# G#          C#  G#      →   C   G
 *   Небеса       Не_беса        Не  беса        Не  беса
 *
 * Після останнього акорду рівняти нема чого. Правки — справа наліво.
 */
export function keepOver(chords: string, words: string, edits: readonly ChordEdit[]): { chords: ChordEdit[]; words: ChordEdit[] } {
  const names = tokenizeChordLine(chords).filter((t) => t.token !== "|" && t.token !== ".");
  // Один пробіл лишається всюди, крім як біля рисок чи крапок, які в цьому рядку пишуть упритул: там зайвий і він.
  const glued = ["|", "."].filter((sep) => new RegExp(`\\${sep}[^\\s|]|[^\\s|]\\${sep}`).test(chords));
  const out: { chords: ChordEdit[]; words: ChordEdit[] } = { chords: [], words: [] };
  for (const e of [...edits].reverse()) {
    out.chords.push(e);
    const next = names.find((t) => t.charStart >= e.end)?.charStart;
    if (next === undefined) continue;
    let more = e.text.length - (e.end - e.start);
    if (more < 0) out.chords.push({ start: e.end, end: e.end, text: " ".repeat(-more) });
    for (const run of chords.slice(e.end, next).matchAll(/\s+/g)) {
      const [from, to] = [e.end + run.index, e.end + run.index + run[0].length];
      const cut = Math.min(more, to - from - (glued.some((sep) => chords[from - 1] === sep || chords[to] === sep) ? 0 : 1));
      if (cut <= 0) continue;
      out.chords.push({ start: from, end: from + cut, text: "" });
      more -= cut;
    }
    if (more <= 0 || next >= words.trimEnd().length) continue;
    // Розсунути слова там, де вже є пробіл чи `_`, найближчий до наступного акорду, а ні — рівно під ним (апостроф іде з літерою після нього).
    const gap = words.slice(e.start, next).search(/[\s_][^\s_]*$/);
    const at = gap >= 0 ? e.start + gap + 1 : next - (next - 1 > e.start && APOSTROPHE.includes(words[next - 1]) ? 1 : 0);
    out.words.push({ start: at, end: at, text: (/\s/.test(gap < 0 ? words[next] : words[at - 1]) ? " " : "_").repeat(more) });
  }
  out.chords.reverse();
  out.words.reverse();
  return out;
}

/** Де опиниться межа `offset` після правок (`edits` — справа наліво). Кінець позначеного (`end`) вставленого за ним пробілу не бере. */
function shiftOffset(offset: number, edits: readonly ChordEdit[], end = false) {
  let out = offset;
  for (const e of edits) {
    if (end && offset === e.start) continue;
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
    const keepTime = holdSungTime(song);
    // Примітки до тексту з межами того, що вони зараз позначають, — до правок.
    const notes = textLines(song).flatMap((t) =>
      Array.from(notesOf(t.line, "words")?.values() ?? [], (note: NoteRecord) => ({ holder: t.line as Line, id: note.id, ends: isTimeRange(note) ? null : textEnds(song, note as TextNote) })),
    );
    // Знизу вгору — місця рядків вище лишаються чинними.
    const lines = textLines(song);
    [...lines.entries()].reverse().forEach(([tl, t]) => {
      if (t.kind !== "chords") return;
      const renamed = chordEdits(t.text, fromKey as SongKeyValue, toKey as SongKeyValue);
      if (!renamed.length) return;
      const under = lines[tl + 1];
      const { chords: edits, words } = under?.kind === "words" && under.text.trim() ? keepOver(t.text, under.text, renamed) : { chords: renamed, words: [] };
      for (const { start, text } of words) insertIn(song, { line: tl + 1, offset: start }, text);
      const base = t.at + 1;
      // Правки йдуть справа наліво — офсети решти лишаються чинними.
      for (const edit of edits) {
        if (edit.end > edit.start) song.text.delete(base + edit.start, edit.end - edit.start);
        if (edit.text) song.text.insert(base + edit.start, edit.text);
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
          ...(hitF && { focus: rel(song.text, base + shiftOffset(ends.f.offset, edits, true), -1) }),
        });
      }
    });
    keepTime();
    shiftVocals(song, keyShift(fromKey, toKey));
    metaMapOf(song.doc).set("key", toKey);
  });
}
