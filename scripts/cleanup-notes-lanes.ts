/**
 * Разова чистка документів пісень після JUS-61 (ADR-0022): стирає те, чого
 * застосунок з 2.20.0 не читає, — задуми на доріжках учасників (`layer ≠ null`),
 * мапу доданих доріжок `planLanes` і давні публічні примітки (`visibleFor: ["all"]`,
 * у будь-якій доріжці маркера). Решту документа не чіпає.
 *
 *   tsx scripts/cleanup-notes-lanes.ts <states.json> <outdir>
 *
 * states.json — [{ songId, state }] (base64 `lines_state`, як вивантажує dry-run.sh).
 * У outdir: `plan.json` (що стерто, по піснях), `cleaned.json` ({ songs: [{ songId, state }] }
 * лише змінених) і `write.sql` — оновлення з запобіжником: пишеться, лише якщо
 * `md5(lines_state)` у базі досі той, що вивантажили (інакше 0 рядків — повторити пізніше).
 * Сам скрипт у базу не пише. Видалити разом із `survey-notes-lanes.ts` після запису.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as Y from "yjs";
import { plansMap, songOf, textLines } from "../src/modules/SongDocument/model";

const [statesPath, outDir] = process.argv.slice(2);
if (!outDir) throw new Error("usage: cleanup-notes-lanes <states.json> <outdir>");
mkdirSync(outDir, { recursive: true });

const rows = JSON.parse(readFileSync(statesPath, "utf8")) as { songId: number; state: string }[];
const md5 = (s: string) => createHash("md5").update(s).digest("hex");
const plan: { songId: number; plans: string[]; planLanes: string[]; publicNotes: string[] }[] = [];
const cleaned: { songId: number; state: string }[] = [];
const sql: string[] = ["begin;"];

for (const { songId, state } of rows) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Buffer.from(state, "base64"));
  const song = songOf(doc);
  const gone = { songId, plans: [] as string[], planLanes: [] as string[], publicNotes: [] as string[] };
  doc.transact(() => {
    const plans = plansMap(doc);
    [...plans.entries()].forEach(([id, p]) => {
      if (p.layer === null) return;
      gone.plans.push(`${p.layer} ${p.color ?? "—"} «${(p.body ?? "").slice(0, 40)}»`);
      plans.delete(id);
    });
    const lanes = doc.getMap("planLanes");
    [...lanes.keys()].forEach((key) => {
      gone.planLanes.push(`${key} ${JSON.stringify(lanes.get(key))}`);
      lanes.delete(key);
    });
    textLines(song).forEach(({ line }) =>
      line.forEach((slot, key) => {
        const notes = slot instanceof Y.Map ? slot.get("notes") : null;
        if (!(notes instanceof Y.Map)) return;
        [...notes.entries()].forEach(([id, n]) => {
          if (!(n as { visibleFor?: string[] }).visibleFor?.includes("all")) return;
          gone.publicNotes.push(`${key} «${String((n as { body?: string }).body ?? "").slice(0, 40)}»`);
          notes.delete(id);
        });
      }),
    );
  });
  if (!gone.plans.length && !gone.planLanes.length && !gone.publicNotes.length) continue;
  const next = Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64");
  plan.push(gone);
  cleaned.push({ songId, state: next });
  sql.push(
    `update song_collab_states c set lines_state = '${next}', updated_at = now() from song_collab_states_song_links l` +
      ` where l.song_collab_state_id = c.id and l.song_id = ${songId} and md5(c.lines_state) = '${md5(state)}';`,
  );
}
sql.push("commit;");

writeFileSync(`${outDir}/plan.json`, JSON.stringify(plan, null, 1));
writeFileSync(`${outDir}/cleaned.json`, JSON.stringify({ songs: cleaned }));
writeFileSync(`${outDir}/write.sql`, sql.join("\n") + "\n");
const sum = (k: "plans" | "planLanes" | "publicNotes") => plan.reduce((n, p) => n + p[k].length, 0);
console.log(`пісень: ${rows.length}; змінено: ${plan.length}; задумів учасників: ${sum("plans")}; доданих доріжок: ${sum("planLanes")}; публічних приміток: ${sum("publicNotes")}`);
plan.forEach((p) => console.log(`  ${p.songId}:`, [...p.plans, ...p.planLanes, ...p.publicNotes].join(" | ")));
