/**
 * Разове переписування приміток на структурних рядках (`NOTE-57`): з 2.68.0
 * застосунок їх не читає. Позначка лише на структурній примітці («/Приспів:»)
 * стає позначкою на всій її частині — від першого символу під нею до
 * останнього перед наступною структурною (так її вже показувала смуга); край
 * на структурній примітці переїжджає на найближчий позначений рядок. Решту
 * документа — текст, інші записи, поля самої примітки — не чіпає.
 *
 *   tsx scripts/retarget-structural-notes.ts <states.json> <outdir>
 *
 * states.json — [{ songId, state }] (base64 `lines_state`, вивантажує dry-run.sh).
 * У outdir: `plan.json` (що переписано), `cleaned.json` ({ songs: [{ songId, state }] }
 * лише змінених) і `write.sql` — з запобіжником: пишеться, лише якщо
 * `md5(lines_state)` у базі досі той, що вивантажили. Сам скрипт у базу не пише.
 * Помилка звірки — код виходу 1 і жодного `write.sql`. Видалити після повторного прогону.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import * as Y from "yjs";
import { isTimeRange, layout, moveNoteText, notesOf, resolveNotes, songOf, textLines, type Line, type Pos, type Song } from "../src/modules/SongDocument/model";
import { fieldsOf, type TextNote } from "../src/modules/SongDocument/model/notes/marks";
import { textEnds } from "../src/modules/SongDocument/model/notes/time";

const [statesPath, outDir] = process.argv.slice(2);
if (!outDir) throw new Error("usage: retarget-structural-notes <states.json> <outdir>");
mkdirSync(outDir, { recursive: true });
rmSync(`${outDir}/write.sql`, { force: true });

const md5 = (s: string) => createHash("md5").update(s).digest("hex");
const textNotes = (song: Song) =>
  textLines(song).flatMap(({ line }) => Array.from(notesOf(line, "words")?.values() ?? [], (note) => ({ holder: line as Line, note })));

/** Нові межі позначки, що стоїть на структурній примітці чи починається або кінчається на ній; `null` — чіпати нічого. */
function target(song: Song, note: TextNote): { a: Pos; f: Pos; section: boolean } | null {
  const ends = textEnds(song, note);
  if (!ends) return null;
  const tls = textLines(song);
  const title = (tl: number) => tls[tl]?.kind === "note";
  if (!title(ends.a.line) && !title(ends.f.line)) return null;
  const marked = tls.map((_, tl) => tl).filter((tl) => tl >= ends.a.line && tl <= ends.f.line && !title(tl) && tls[tl].text);
  const section = !marked.length;
  let [first, last] = [marked[0], marked[marked.length - 1]];
  if (section) {
    let from = ends.f.line;
    while (!title(from)) from--;
    let to = from + 1;
    while (to < tls.length && !title(to)) to++;
    const under = tls.map((_, tl) => tl).filter((tl) => tl > from && tl < to && tls[tl].text);
    if (!under.length) throw new Error(`під «${tls[from].text}» немає тексту`);
    [first, last] = [under[0], under[under.length - 1]];
  }
  return {
    a: first === ends.a.line ? ends.a : { line: first, offset: 0 },
    f: last === ends.f.line ? ends.f : { line: last, offset: tls[last].text.length },
    section,
  };
}

/** Усе, крім позначок, що змінили: текст, рядки, інші записи й поля приміток. */
const rest = (doc: Y.Doc, song: Song, ids: Set<string>) =>
  JSON.stringify({
    text: song.text.toDelta().map((op: { insert: unknown }) => (typeof op.insert === "string" ? op.insert : null)),
    rows: layout(song).map((l) => [l.chords, l.words, l.texts]),
    slots: textLines(song).map(({ line }) => {
      const json = line.toJSON() as Record<string, { notes?: Record<string, unknown> }>;
      for (const id of ids) delete json.words?.notes?.[id];
      return json;
    }),
    fields: textNotes(song)
      .filter(({ note }) => ids.has(note.id))
      .map(({ note }) => JSON.stringify(fieldsOf(note)))
      .sort(),
    others: [...doc.share.keys()].filter((k) => doc.share.get(k) !== (song.text as unknown)).sort().map((k) => [k, doc.share.get(k)!.toJSON()]),
  });

const rows = JSON.parse(readFileSync(statesPath, "utf8")) as { songId: number; state: string }[];
const plan: { songId: number; notes: { id: string; was: string; now: string; section: boolean }[] }[] = [];
const cleaned: { songId: number; state: string }[] = [];
const sql: string[] = ["begin;"];
const problems: string[] = [];

for (const { songId, state } of rows) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Buffer.from(state, "base64"));
  const song = songOf(doc);
  try {
    const todo = textNotes(song).flatMap(({ holder, note }) => {
      const to = isTimeRange(note) ? null : target(song, note as TextNote);
      return to ? [{ holder, note: note as TextNote, to }] : [];
    });
    if (!todo.length) continue;
    const ids = new Set(todo.map((t) => t.note.id));
    if (todo.some((t) => t.note.lead === "time")) throw new Error("примітка з часом зі смуги стоїть на структурній — дивитись руками");
    const [before, count] = [rest(doc, song, ids), textNotes(song).length];
    doc.transact(() => todo.forEach(({ holder, note, to }) => moveNoteText(song, holder, "words", note.id, to.a, to.f)));
    if (rest(doc, song, ids) !== before) throw new Error("змінилось щось, крім позначок");
    if (textNotes(song).length !== count) throw new Error("кількість приміток інша");

    // Записане прочитати ще раз — новим документом, як його відкриє застосунок.
    const next = Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64");
    const again = new Y.Doc();
    Y.applyUpdate(again, Buffer.from(next, "base64"));
    const read = songOf(again);
    const tls = textLines(read);
    const views = resolveNotes(read, null, () => true);
    const lost = views.filter((v) => ids.has(v.note.id) && (v.status !== "visible" || !v.span));
    if (lost.length) throw new Error(`після запису не видно: ${lost.map((v) => v.note.id).join(", ")}`);
    if (textNotes(read).some(({ note }) => !isTimeRange(note) && target(read, note as TextNote))) throw new Error("лишились позначки на структурних");

    const at = (p: Pos) => `${p.line}:${p.offset} «${tls[p.line].text.slice(0, 24)}»`;
    plan.push({ songId, notes: todo.map(({ note, to }) => ({ id: note.id, was: note.quote.split("\n")[0], now: `${at(to.a)} → ${at(to.f)}`, section: to.section })) });
    cleaned.push({ songId, state: next });
    sql.push(
      `update song_collab_states c set lines_state = '${next}', updated_at = now() from song_collab_states_song_links l` +
        ` where l.song_collab_state_id = c.id and l.song_id = ${songId} and md5(c.lines_state) = '${md5(state)}';`,
    );
  } catch (e) {
    problems.push(`${songId}: ${(e as Error).message}`);
  }
}
sql.push("commit;");

writeFileSync(`${outDir}/plan.json`, JSON.stringify(plan, null, 1));
writeFileSync(`${outDir}/cleaned.json`, JSON.stringify({ songs: cleaned }));
const all = plan.flatMap((p) => p.notes);
console.log(`пісень: ${rows.length}; змінено: ${plan.length}; приміток на всю частину: ${all.filter((n) => n.section).length}; лише край: ${all.filter((n) => !n.section).length}`);
plan.forEach((p) => p.notes.forEach((n) => console.log(`  ${p.songId}: «${n.was}» → ${n.now}${n.section ? "" : "  (край)"}`)));
problems.forEach((p) => console.log("ПРОБЛЕМА", p));
if (problems.length) process.exit(1);
writeFileSync(`${outDir}/write.sql`, sql.join("\n") + "\n");
