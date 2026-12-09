/**
 * Перенесення пісні на вільні рядки (ADR-0013): акорди, записані доріжкою
 * маркера (`маркер.chords.text`), стають рядком тексту.
 *
 *  - у рядку є слова чи структурна примітка — новий маркер з акордами стає
 *    **перед** ним: рядок слів лишається головним, доріжки, довжина й
 *    задуми — на своєму місці;
 *  - слів немає — акорди вписуються в текст того самого маркера: рядок самих
 *    акордів лишається тим самим маркером, з усім, що на ньому.
 *
 * Примітки на акордах переїжджають на маркер рядка акордів, з позиціями в
 * спільному тексті. Слот акордів лишається порожнім, а не зникає: стара PWA
 * (до «Оновити») його читає.
 *
 * Звіт — що змінить вигляд: акорди, які розпізнавач не вважає акордами
 * (стануть словами), рядок самих акордів, що злипнеться з рядком слів під
 * ним, акорди над структурною приміткою. Викликати в транзакції.
 */
import * as Y from "yjs";
import { allLanes } from "./lanes";
import { notesOf, rel, type NoteRecord, type TextRange } from "./notes/marks";
import { laneText, textKind, textLines } from "./read";
import { newLine, type Song } from "./song";

export type LiftReport = {
  /** Скільки рядків акордів перенесено. */
  lifted: number;
  /** Текст акордів, що стане словами (розпізнавач не вважає його акордами). */
  notChords: string[];
  /** Рядок самих акордів злипнеться з рядком слів під ним в один рядок пісні. */
  joined: string[];
  /** Акорди над структурною приміткою — окремим рядком акордів перед нею. */
  overNote: string[];
  /** Примітки на акордах, чиє позначене вже зникло, — переїхали як є (будуть втрачені). */
  lostNotes: number;
};

export const hasChordSlots = (song: Song) => textLines(song).some((t) => (laneText(t.line, "chords")?.length ?? 0) > 0);

export function liftChords(song: Song): LiftReport {
  const report: LiftReport = { lifted: 0, notChords: [], joined: [], overNote: [], lostNotes: 0 };
  const lanes = allLanes(song.doc);
  const before = textLines(song);
  const hadChords = before.map((t) => (laneText(t.line, "chords")?.length ?? 0) > 0);
  // Знизу вгору — місця рядків вище лишаються чинними.
  for (let i = before.length - 1; i >= 0; i--) {
    const { line, at, text } = before[i];
    const slot = laneText(line, "chords");
    const chords = slot?.toString() ?? "";
    if (!slot || !chords) continue;
    // Що позначали примітки акордів — до правок (слот акордів — давній, `notesOf` його вже не читає).
    const kept = (line.get("chords") as Y.Map<unknown>).get("notes") as Y.Map<NoteRecord> | undefined;
    const pos = (json: unknown) => Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(json), song.doc);
    const notes = Array.from(kept?.values() ?? [], (note) => {
      const { anchor, focus } = note as NoteRecord & TextRange;
      const [a, f] = [pos(anchor), pos(focus)];
      return { note, span: a && f && a.type === slot && f.type === slot && f.index > a.index ? [a.index, f.index] : null };
    });

    if (textKind(chords) !== "chords") report.notChords.push(chords);
    let holder = line;
    if (text) {
      if (text.startsWith("/")) report.overNote.push(`${chords} ⟶ ${text}`);
      holder = newLine(lanes);
      song.text.insertEmbed(at, holder);
    } else if (before[i + 1]?.kind === "words" && !hadChords[i + 1] && textKind(chords) === "chords") {
      report.joined.push(`${chords} ⟶ ${before[i + 1].text}`);
    }
    // Акорди — одразу після маркера `holder`, що стоїть на місці `at`.
    song.text.insert(at + 1, chords);
    const base = at + 1;
    notes.forEach(({ note, span }) => {
      if (!span) report.lostNotes++;
      const moved = span ? { ...note, anchor: rel(song.text, base + span[0], 0), focus: rel(song.text, base + span[1], -1) } : note;
      kept?.delete(note.id);
      notesOf(holder, "words").set(note.id, moved);
    });
    slot.delete(0, slot.length);
    report.lifted++;
  }
  return report;
}
