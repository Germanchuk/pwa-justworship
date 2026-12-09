/**
 * Документ пісні — модель (ADR-0007, ADR-0013): увесь текст пісні — один
 * `Y.Text`, рядки тексту в ньому розмічені вбудованими маркерами.
 *
 *   song: Y.Text   ▸Am      F▸Ти святий, Господь▸▸/Приспів▸…
 *     ▸ — маркер рядка тексту, вбудована в текст Y.Map:
 *       words:      Y.Map { notes: Y.Map }                — примітки до тексту рядка
 *       <id>:       Y.Map { cells: Y.Map, notes: Y.Map }  — додана доріжка пісні (`lanes.ts`, ADR-0008)
 *       chords:     Y.Map { text, notes }                 — лише давній запис (до ADR-0013)
 *     текст рядка — символи між його маркером і наступним; вид рядка (акорди,
 *     слова, примітка, порожній) — з вмісту (`textKind`).
 *
 *   Рядок пісні (смуга, час, доріжки) — похідний (`layout`): рядок акордів і
 *   рядок слів під ним — один рядок пісні; його доріжки, довжина й межі
 *   задумів — на маркері слів (без слів — акордів).
 *
 *   lanes: Y.Map — доріжки пісні (`lanes.ts`); meta: Y.Map — шапка пісні
 *   (`meta.ts`); plans: Y.Map — динаміка, задуми на її доріжках
 *   (`dynamics.ts`); особисте поза рядками — `personal.ts`.
 *
 * Чому так: Enter — це вставка маркера, склеювання — видалення маркера.
 * Текст між рядками ніколи не копіюється, тож одночасні Enter не задвоюють
 * хвіст, а набране в рядок, який хтось у цю мить склеює, не губиться.
 *
 * Маркер — ідентичність рядка тексту: той самий об'єкт Y.Map, доки рядок
 * живий. Перший символ тексту — маркер рядка №0; правила його не видаляють.
 */
import * as Y from "yjs";
import { writeRuns, type DynamicsStepKey } from "./dynamics";
import { allLanes, isBuiltinKind, newSlot, type LaneDef } from "./lanes";
import { layout } from "./read";

/** Доріжка рядка пісні — її id: `words`, `chords` або id доданої (`lanes.ts`). */
export type LaneType = string;
export const LANES: readonly LaneType[] = ["chords", "words"];
/** Вид рядка пісні. */
export type LineKind = "segment" | "empty" | "note";
/** Вид рядка тексту — з вмісту (`textKind`). */
export type TextKind = "empty" | "note" | "chords" | "words";

/** Маркер рядка тексту — вбудована в текст пісні Y.Map; він же ідентичність рядка. */
export type Line = Y.Map<unknown>;
export type Song = { doc: Y.Doc; text: Y.Text };
/** Рядок засіву; `dynamics` / `dynamicsBy` — колір загальної й особистих доріжок динаміки (стануть задумами, `appendLines`). */
export type LineInit = {
  words?: string;
  chords?: string;
  dynamics?: DynamicsStepKey | null;
  dynamicsBy?: Record<string, DynamicsStepKey>;
};

/** Рядок тексту: маркер, де він стоїть у тексті пісні, текст і вид. */
export type TextLine = { line: Line; at: number; text: string; kind: TextKind };

/**
 * Рядок пісні: головний маркер (`line`) і де він стоїть, з якого рядка тексту
 * починається (`first`) і скільки їх (1 чи 2), акорди й слова.
 */
export type LineAt = { line: Line; at: number; first: number; texts: number; chords: string; words: string };

/** Місце в тексті пісні: рядок тексту і символ у ньому. */
export type Pos = { line: number; offset: number };

/** Чи може цей учасник правити рядок тексту (бачить його). */
export type CanEdit = (line: number) => boolean;

export const songOf = (doc: Y.Doc): Song => ({ doc, text: doc.getText("song") });

/**
 * Новий маркер. Поля створюються разом із ним, тож ніхто не створює їх
 * одночасно з іншим; слоти — для приміток тексту й усіх доданих доріжок
 * `lanes` (і прибраних — повернута доріжка має мати слот).
 */
export function newLine(lanes: readonly LaneDef[] = []): Line {
  const line = new Y.Map<unknown>();
  line.set("words", newSlot("words"));
  lanes.forEach((lane) => isBuiltinKind(lane.kind) || line.set(lane.id, newSlot(lane.kind)));
  return line;
}

/** Дописати рядки в кінець пісні (засів документа); колір рядків — задумами доріжок динаміки. */
export function appendLines(song: Song, inits: LineInit[]) {
  const all = allLanes(song.doc);
  const first = layout(song).length;
  // Акорди — окремим рядком тексту над словами; колір — на рядку пісні.
  inits.forEach(({ words = "", chords }) => {
    if (chords) {
      song.text.insertEmbed(song.text.length, newLine(all));
      song.text.insert(song.text.length, chords);
    }
    if (words || !chords) {
      song.text.insertEmbed(song.text.length, newLine(all));
      if (words) song.text.insert(song.text.length, words);
    }
  });
  const lines = layout(song);
  const initOf = (ln: number) => (ln >= first ? inits[ln - first] : undefined);
  writeRuns(song, null, (_, ln) => initOf(ln)?.dynamics ?? null, lines);
  new Set(inits.flatMap((i) => Object.keys(i.dynamicsBy ?? {}))).forEach((nick) =>
    writeRuns(song, nick, (_, ln) => initOf(ln)?.dynamicsBy?.[nick] ?? null, lines),
  );
}
