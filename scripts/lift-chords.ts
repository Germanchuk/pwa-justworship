/**
 * Перенесення пісень на вільні рядки (ADR-0013, `model/upgrade.ts`): акорди з
 * доріжки маркера стають рядком тексту. Нічого не пише в базу: читає
 * вивантаження й пише файл з новими станами.
 *
 *   tsx scripts/lift-chords.ts <export.json> <out.json>
 *
 * export.json — [{ songId, state }] з `song_collab_states.lines_state` (base64 Yjs);
 * out.json    — { songs: [{ songId, state, was }], report } — `was` — старий стан
 *               (запис перевіряє, що пісню не правили після вивантаження).
 *
 * Незалежна звірка для кожної пісні: тексти рядків після перенесення — це
 * старі рядки по порядку (акорди рядка, потім його слова); задуми, доріжки й
 * шапка — ті самі байти; приміток стільки ж; слотів акордів з текстом немає.
 */
import { readFileSync, writeFileSync } from "node:fs";
import * as Y from "yjs";
import { filledLanes, hasChordSlots, layout, liftChords, markerId, songOf, textLines, type LiftReport } from "../src/modules/SongDocument/model";

const [exportPath, outPath] = process.argv.slice(2);
if (!outPath) throw new Error("usage: lift-chords <export.json> <out.json>");

const rows = JSON.parse(readFileSync(exportPath, "utf8")) as { songId: number; state: string }[];
const load = (state: string) => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Buffer.from(state, "base64"));
  return songOf(doc);
};
type Slot = Y.Map<unknown>;
const chordsOf = (line: Y.Map<unknown>) => ((line.get("chords") as Slot | undefined)?.get("text") as Y.Text | undefined)?.toString() ?? "";
/** Старі рядки тексту: на кожен маркер — акорди (якщо є), далі слова (або порожній рядок). */
const oldTexts = (song: ReturnType<typeof songOf>) =>
  textLines(song).flatMap((t) => [...(chordsOf(t.line) ? [chordsOf(t.line)] : []), ...(t.text || !chordsOf(t.line) ? [t.text] : [])]);
const json = (doc: Y.Doc, name: string) => JSON.stringify(doc.getMap(name).toJSON());
const noteCount = (song: ReturnType<typeof songOf>) =>
  textLines(song).reduce((n, t) => {
    let c = 0;
    t.line.forEach((slot) => {
      const notes = slot instanceof Y.Map ? slot.get("notes") : undefined;
      if (notes instanceof Y.Map) c += notes.size;
    });
    return n + c;
  }, 0);

/**
 * Що сховається: доріжки з вмістом і межі задумів на маркерах, які після
 * перенесення вже не головні в рядку пісні (рядок акордів над словами).
 */
function hiddenAfter(song: ReturnType<typeof songOf>): string[] {
  const heads = new Set(layout(song).map((r) => r.line));
  const out: string[] = [];
  const ids = new Map<string, string>();
  textLines(song).forEach((t) => {
    if (heads.has(t.line)) return;
    const id = markerId(t.line);
    ids.set(`${id.client}:${id.clock}`, t.text);
    if (filledLanes(t.line).length) out.push(`доріжки на «${t.text}»`);
  });
  song.doc.getMap("plans").forEach((plan) => {
    const p = plan as { start: { line: { client: number; clock: number } }; end: { line: { client: number; clock: number } } };
    [p.start.line, p.end.line].forEach((l) => {
      const text = ids.get(`${l.client}:${l.clock}`);
      if (text !== undefined) out.push(`задум на «${text}»`);
    });
  });
  return out;
}

const songs: { songId: number; state: string; was: string }[] = [];
const hidden: string[] = [];
const report: Record<number, LiftReport> = {};
const failures: string[] = [];
let untouched = 0;
for (const { songId, state } of rows) {
  const song = load(state);
  if (!hasChordSlots(song)) {
    untouched++;
    continue;
  }
  const expected = oldTexts(song);
  const before = { plans: json(song.doc, "plans"), lanes: json(song.doc, "lanes"), meta: json(song.doc, "meta"), notes: noteCount(song) };
  let r: LiftReport | undefined;
  song.doc.transact(() => {
    r = liftChords(song);
  });
  const next = Buffer.from(Y.encodeStateAsUpdate(song.doc)).toString("base64");
  // Звірка — на стані, прочитаному заново з байтів, що підуть у базу.
  const back = load(next);
  const got = textLines(back).map((t) => t.text);
  const problems = [
    JSON.stringify(got) !== JSON.stringify(expected) && "тексти рядків не ті",
    json(back.doc, "plans") !== before.plans && "задуми змінились",
    json(back.doc, "lanes") !== before.lanes && "доріжки змінились",
    json(back.doc, "meta") !== before.meta && "шапка змінилась",
    noteCount(back) !== before.notes && "приміток не стільки ж",
    hasChordSlots(back) && "лишились акорди в слотах",
  ].filter(Boolean);
  if (problems.length) {
    failures.push(`${songId}: ${problems.join(", ")}`);
    continue;
  }
  hiddenAfter(back).forEach((h) => hidden.push(`${songId}: ${h}`));
  songs.push({ songId, state: next, was: state });
  report[songId] = r!;
}

writeFileSync(outPath, JSON.stringify({ songs, report }, null, 1));
const sum = (k: "notChords" | "joined" | "overNote") => Object.values(report).reduce((n, r) => n + r[k].length, 0);
console.log(
  `пісень ${rows.length}: перенесено ${songs.length}, без акордів у слотах ${untouched}, помилок ${failures.length}; ` +
    `рядків акордів ${Object.values(report).reduce((n, r) => n + r.lifted, 0)}`,
);
console.log(`зміни вигляду: не акорди → слова ${sum("notChords")}, злипнуться з рядком слів ${sum("joined")}, акорди над приміткою ${sum("overNote")}`);
for (const [id, r] of Object.entries(report)) {
  r.notChords.forEach((t) => console.log(`  ${id} слова:      ${JSON.stringify(t)}`));
  r.joined.forEach((t) => console.log(`  ${id} злипнеться: ${JSON.stringify(t)}`));
  r.overNote.forEach((t) => console.log(`  ${id} над /:      ${JSON.stringify(t)}`));
  if (r.lostNotes) console.log(`  ${id} приміток на акордах уже без позначеного: ${r.lostNotes}`);
}
console.log(`сховається (дані на маркерах, що вже не головні): ${hidden.length}`);
hidden.forEach((line) => console.log("  ", line));
failures.forEach((line) => console.log("  ПОМИЛКА", line));
if (failures.length) process.exit(1);
