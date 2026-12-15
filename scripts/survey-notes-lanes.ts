/**
 * Огляд документів пісень під JUS-61 (ADR-0020), лише читання: що з
 * прибраного є в даних (задуми учасників, додані доріжки, публічні
 * примітки), і чи кожна пісня читається новим кодом — без жодного запису.
 *
 *   tsx scripts/survey-notes-lanes.ts <states.json>
 *
 * states.json — [{ songId, state }] (base64 `lines_state`).
 * Тимчасовий: видалити разом зі скриптом чистки.
 */
import { readFileSync } from "node:fs";
import * as Y from "yjs";
import { dynamicsLanes, laneNotes, layout, notesOf, plansMap, resolveNotes, resolvePlans, songOf, textLines } from "../src/modules/SongDocument/model";

const rows = JSON.parse(readFileSync(process.argv[2], "utf8")) as { songId: number; state: string }[];
const total = { songs: 0, plansShared: 0, plansMember: 0, songsMemberPlans: 0, planLanes: 0, songsPlanLanes: 0, notes: 0, notesPublic: 0, songsPublic: 0, laneNotes: 0, untouched: 0 };
const problems: string[] = [];
const memberPlans: Record<number, number> = {};
const publicNotes: Record<number, string[]> = {};
for (const { songId, state } of rows) {
  total.songs++;
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Buffer.from(state, "base64"));
  const before = Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64");
  let changed = false;
  doc.on("update", () => (changed = true));
  const song = songOf(doc);
  try {
    plansMap(doc).forEach((p) => {
      if (p.layer === null) total.plansShared++;
      else total.plansMember++, (memberPlans[songId] = (memberPlans[songId] ?? 0) + 1);
    });
    if (memberPlans[songId]) total.songsMemberPlans++;
    const pl = doc.getMap("planLanes").size;
    total.planLanes += pl;
    if (pl) total.songsPlanLanes++;
    for (const t of textLines(song)) {
      notesOf(t.line, "words")?.forEach((n) => {
        total.notes++;
        if (n.visibleFor.includes("all")) total.notesPublic++, (publicNotes[songId] ??= []).push(n.body.slice(0, 30));
      });
    }
    if (publicNotes[songId]) total.songsPublic++;
    // Усе, що читає новий застосунок, відкриваючи пісню.
    layout(song);
    resolvePlans(song);
    resolveNotes(song, null, () => true);
    resolveNotes(song, ["gmann"], () => true);
    total.laneNotes += laneNotes(song).length;
    dynamicsLanes(song, "gmann", ["gmann"]);
  } catch (e) {
    problems.push(`${songId}: ${(e as Error).message}`);
  }
  const after = Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64");
  if (!changed && before === after) total.untouched++;
  else problems.push(`${songId}: читання змінило документ`);
}
console.log(JSON.stringify(total, null, 1));
console.log("задуми учасників по піснях:", JSON.stringify(memberPlans));
console.log("публічні примітки по піснях:", JSON.stringify(publicNotes));
problems.forEach((p) => console.log("ПРОБЛЕМА", p));
if (problems.length) process.exit(1);
