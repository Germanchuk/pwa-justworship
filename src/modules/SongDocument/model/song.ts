/**
 * Документ пісні — модель (ADR-0007): слова всієї пісні — один `Y.Text`,
 * рядки в ньому розмічені вбудованими маркерами.
 *
 *   song: Y.Text   ▸Ти святий, Господь▸Твоє світло серед ночі▸/Приспів▸…
 *     ▸ — маркер рядка, вбудована в текст Y.Map:
 *       chords:     Y.Map { text: Y.Text, notes: Y.Map }  — рядок акордів і його примітки
 *       words:      Y.Map { notes: Y.Map }                — примітки слів (самі слова — у тексті пісні)
 *       <id>:       Y.Map { cells: Y.Map, notes: Y.Map }  — додана доріжка пісні (`lanes.ts`, ADR-0008)
 *     слова рядка — символи між його маркером і наступним.
 *     (До 2026-12-05 на маркері ще лежала динаміка: `dynamics`, `dynamicsBy` —
 *     її переносить у задуми `upgradeDynamics`.)
 *
 *   lanes: Y.Map — доріжки пісні (`lanes.ts`); meta: Y.Map — шапка пісні
 *   (`meta.ts`); plans: Y.Map — динаміка, задуми на її доріжках
 *   (`dynamics.ts`); особисте поза рядками — `personal.ts`.
 *
 * Чому так: Enter — це вставка маркера, склеювання — видалення маркера.
 * Слова між рядками ніколи не копіюються, тож одночасні Enter не задвоюють
 * хвіст, а набране в рядок, який хтось у цю мить склеює, не губиться. (Yjs
 * не вміє переносити — лише копіювати й видаляти; тут переносити нічого.)
 *
 * Маркер — ідентичність рядка: той самий об'єкт Y.Map, доки рядок живий.
 * Перший символ тексту — маркер рядка №0; правила його не видаляють.
 */
import * as Y from "yjs";
import { writeRuns, type DynamicsStepKey } from "./dynamics";
import { allLanes, isBuiltinKind, newSlot, type LaneDef } from "./lanes";
import { layout } from "./read";

/**
 * Текстова доріжка рядка — її id: `words`, `chords` або id доданої текстової
 * (`lanes.ts`). Слова й акорди завжди внизу рядка: акорди над словами (ADR-0008).
 */
export type LaneType = string;
export const LANES: readonly LaneType[] = ["chords", "words"];
export type LineKind = "segment" | "empty" | "note";

/** Маркер рядка — вбудована в текст пісні Y.Map; він же ідентичність рядка. */
export type Line = Y.Map<unknown>;
export type Song = { doc: Y.Doc; text: Y.Text };
/** Рядок засіву; `dynamics` / `dynamicsBy` — колір загальної й особистих доріжок динаміки (стануть задумами, `appendLines`). */
export type LineInit = {
  words?: string;
  chords?: string;
  dynamics?: DynamicsStepKey | null;
  dynamicsBy?: Record<string, DynamicsStepKey>;
};

/** Рядок у тексті пісні: маркер, де він стоїть у тексті, і слова рядка. */
export type LineAt = { line: Line; at: number; words: string };

/** Місце в документі: рядок, доріжка, символ. */
export type Pos = { line: number; lane: LaneType; offset: number };

/** Чи може цей учасник правити доріжку рядка (бачить її); доріжка — `words`, `chords` або id доданої. */
export type CanEdit = (line: number, lane: string) => boolean;

export const songOf = (doc: Y.Doc): Song => ({ doc, text: doc.getText("song") });

/**
 * Новий маркер. Поля створюються разом із ним, тож ніхто не створює їх
 * одночасно з іншим; слоти — для слів, акордів і всіх доріжок `lanes`
 * (і прибраних — повернута доріжка має мати слот).
 */
export function newLine({ chords = "" }: { chords?: string } = {}, lanes: readonly LaneDef[] = []): Line {
  const line = new Y.Map<unknown>();
  line.set("chords", newSlot("chords", chords));
  line.set("words", newSlot("words"));
  lanes.forEach((lane) => isBuiltinKind(lane.kind) || line.set(lane.id, newSlot(lane.kind)));
  return line;
}

/** Дописати рядки в кінець пісні (засів документа); колір рядків — задумами доріжок динаміки. */
export function appendLines(song: Song, inits: LineInit[]) {
  const all = allLanes(song.doc);
  const first = layout(song).length;
  inits.forEach(({ words = "", chords }) => {
    song.text.insertEmbed(song.text.length, newLine({ chords }, all));
    if (words) song.text.insert(song.text.length, words);
  });
  const lines = layout(song);
  const initOf = (ln: number) => (ln >= first ? inits[ln - first] : undefined);
  writeRuns(song, null, (_, ln) => initOf(ln)?.dynamics ?? null, lines);
  new Set(inits.flatMap((i) => Object.keys(i.dynamicsBy ?? {}))).forEach((nick) =>
    writeRuns(song, nick, (_, ln) => initOf(ln)?.dynamicsBy?.[nick] ?? null, lines),
  );
}
