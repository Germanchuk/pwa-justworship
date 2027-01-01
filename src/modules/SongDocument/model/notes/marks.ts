/**
 * Примітки до тексту — на маркері свого рядка тексту (`маркер.words.notes`,
 * хоч би що в рядку було — слова чи акорди); примітки клітинкової доріжки —
 * у її слоті на головному маркері рядка пісні. Ключ — id примітки. Запис
 * незмінний (правка тексту чи адресатів — новий запис під тим самим ключем).
 *
 * Назовні примітка адресується як і раніше: рядок пісні й доріжка (`words`,
 * `chords` чи id доданої) — так її бачить смуга; вертикальний редактор
 * перекладає це в рядок тексту (`textOfLane`, `laneOfText`).
 *
 * Позначка в тексті — діапазон символів через відносні позиції Yjs у
 * спільному тексті пісні, тож позиції переживають Enter і склеювання без
 * перерахунку — переїжджає лише запис. Початок прив'язаний до першого
 * позначеного символу, кінець — до останнього: дописане по краях у позначку
 * не входить.
 *
 * Позначка в тексті може йти крізь кілька рядків (ADR-0022): від першого
 * позначеного символу до останнього, акорди між ними — транзитом, структурні
 * примітки — повз (`NOTE-57`). У смузі вона ще й проміжок часу на доріжках адресатів, і тоді
 * координат дві (`time.ts`): головна — та, у якій межі правили останніми.
 * Правили в смузі — у записі ще й `span` (межі в часі, як у задуму) і
 * `lead: "time"`; позначку в тексті тоді теж переписано — з часу.
 *
 * Клітинкова доріжка (таби, кахон, прямокутники) — псевдо-текст, де «символ»
 * — крок (у табах — усі шість струн кроку разом). Її позначка — проміжок часу
 * від початку рядка в тіках (`cellSpan`): масштаб показу її не зсуває, а
 * склеювання зсуває на довжину першого рядка, як і клітинки.
 */
import * as Y from "yjs";
import { withCurrentKeys } from "@/lib/accountKeys";
import { cellsQuote, lineTicks } from "../cells";
import { allLanes, type CellKind } from "../lanes";
import { readMeta } from "../meta";
import { laneMap, laneOf, laneText, layout, lineOfIndex, rowOfText, textLines } from "../read";
import type { LaneType, Line, LineAt, Pos, Song } from "../song";
import type { PlanEdge } from "../dynamics";

/**
 * Кому видно примітку: ніки (автор і адресати). `ALL` — давній публічний
 * коментар (`NOTE-3`): з 2026-12-15 не читається (ADR-0022).
 */
export const ALL = "all";

/** Позначка в тексті — відносні позиції Yjs. */
export type TextRange = { anchor: unknown; focus: unknown; quote: string };
/** Позначка на клітинковій доріжці — `from…to` у тіках від початку рядка. */
export type TimeRange = { from: number; to: number; quote: string };
export type NoteRange = TextRange | TimeRange;
export const isTimeRange = (range: NoteRange): range is TimeRange => typeof (range as TimeRange).from === "number";
export type NoteRecord = NoteRange &
  NoteFields & {
    /** Межі в часі — коли правили в смузі (`time.ts`). */
    span?: NoteSpan;
    /** Головна координата — час (межі правили в смузі останніми); без нього — текст. */
    lead?: "time";
    /**
     * Позначка може йти крізь рядки (ADR-0022). Давні записи — без нього: їхню
     * позначку, як і раніше, видно лише в рядку першого символу (Enter посеред
     * позначеного лишав її першій частині).
     */
    across?: true;
  };
/** Поля примітки, крім позначки. */
export type NoteFields = {
  id: string;
  author: string;
  visibleFor: string[];
  /** Колір підсвітки (hex) або `STRIKE` — закреслення. */
  color: string;
  /** Текст картки; порожній — просто підсвітка. */
  body: string;
  /** Коли з'явилась (мс): з тих, що налазять на доріжці смуги, видно новішу. Давні записи — без нього (0). */
  t?: number;
};
/** Межі примітки в часі — як у задуму (`dynamics.ts`): маркер рядка пісні й тік. */
export type NoteSpan = { start: PlanEdge; end: PlanEdge };
/** Позначка в тексті, а коли межі правили в смузі, — ще й час, і тоді головний він (`lead`). */
export type TextNote = NoteRecord & TextRange;

export const STRIKE = "strike";

/** Записи приміток доріжки маркера; текст (слова чи акорди) — у `words`. */
export const notesOf = (line: Line, lane: LaneType) => laneMap(line, lane === "chords" ? "words" : lane)?.get("notes") as Y.Map<NoteRecord>;

/** Рядок тексту, що несе доріжку `words` чи `chords` рядка пісні `ln` (−1 — такої в рядку немає). */
export function textOfLane(song: Song, ln: number, lane: LaneType): number {
  const r = layout(song)[ln];
  if (!r) return -1;
  const tl = textLines(song)[r.first];
  if (lane === "chords") return tl?.kind === "chords" ? r.first : -1;
  return r.texts === 2 ? r.first + 1 : tl?.kind === "chords" ? -1 : r.first;
}

/** Рядок пісні й доріжка, якими є рядок тексту `tl`. */
export function laneOfText(song: Song, tl: number): { line: number; lane: "words" | "chords" } {
  const line = rowOfText(song, tl);
  return { line, lane: textLines(song)[tl]?.kind === "chords" ? "chords" : "words" };
}

/**
 * Чиїми очима дивимось — набір ніків. Примітку видно, коли її бачить КОЖЕН
 * з набору: усі з набору серед адресатів. Порожній набір не бачить нічого.
 */
export type Audience = readonly string[];

export const canSee = (note: NoteRecord, audience: Audience) => audience.length > 0 && audience.every((nick) => note.visibleFor.includes(nick));

/** Давній публічний коментар (`NOTE-3`) — не читається (ADR-0022). */
export const isPublic = (note: NoteRecord) => note.visibleFor.includes(ALL);

export const rel = (type: Y.AbstractType<unknown>, index: number, assoc: number) =>
  Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(type, index, assoc));

/** Клітинкова доріжка рядка: її вид і слот; `null` — доріжка текстова. */
function cellSlot(song: Song, line: Line, lane: LaneType) {
  const slot = line.get(lane);
  const kind = allLanes(song.doc).find((l) => l.id === lane)?.kind;
  return slot instanceof Y.Map && slot.has("cells") && kind ? { slot: slot as Y.Map<unknown>, kind: kind as CellKind } : null;
}

/** Позначка на символах `from…to` доріжки рядка `ln` (клітинкова — на тіках `from…to`). */
export function noteRange(song: Song, ln: number, lane: LaneType, from: number, to: number): NoteRange {
  const l = layout(song)[ln];
  const cells = cellSlot(song, l.line, lane);
  if (cells) return { from, to, quote: cellsQuote(cells.kind, cells.slot, from, to, readMeta(song.doc).timeSignature) };
  const base = textLines(song)[textOfLane(song, ln, lane)].at + 1;
  return { anchor: rel(song.text, base + from, 0), focus: rel(song.text, base + to, -1), quote: laneOf(l, lane).slice(from, to) };
}

/** Де зараз позначене: рядок і символи (у клітинковій доріжці — тіки), або null — позначене зникло. */
export type TextAt = { line: number; from: number; to: number };

/**
 * Позначене в тексті — у рядку тексту, де зараз перший позначений символ, і
 * не далі його кінця (Enter посеред позначеного лишає позначку на першій
 * частині).
 */
export function resolveText(song: Song, range: TextRange): TextAt | null {
  const at = (json: unknown) => Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(json), song.doc);
  const a = at(range.anchor);
  const f = at(range.focus);
  if (!a || !f || a.type !== song.text || f.type !== song.text) return null;
  const tls = textLines(song);
  const tl = lineOfIndex(tls, a.index);
  if (tl < 0) return null;
  const start = tls[tl].at + 1;
  const from = Math.max(a.index, start) - start;
  const to = Math.min(f.index, start + tls[tl].text.length) - start;
  return to > from ? { line: tl, from, to } : null;
}

/**
 * Де зараз позначене — у рядках пісні: текст — у рядку пісні й доріжці
 * (`words` / `chords`) свого рядка тексту; клітинкова — у рядку `owner`, де
 * лежить запис. `lane` — доріжка, де примітка опинилась.
 */
export function resolveRange(song: Song, lines: readonly LineAt[], owner: number, range: NoteRange, slot: LaneType = "words"): (TextAt & { lane?: LaneType }) | null {
  if (isTimeRange(range)) {
    if (owner < 0) return null;
    // Рядок укоротили — позначене за кінцем сховане разом із клітинками; подовжать — повернеться.
    const end = lineTicks(lines[owner].line, readMeta(song.doc).timeSignature);
    return range.from < end && range.to > range.from ? { line: owner, from: range.from, to: Math.min(range.to, end) } : null;
  }
  if (slot !== "words") {
    // Додана текстова доріжка (вигуки) — позиції в її власному тексті на головному маркері.
    const text = owner >= 0 ? laneText(lines[owner].line, slot) : undefined;
    const at = (json: unknown) => Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(json), song.doc);
    const [a, f] = [at(range.anchor), at(range.focus)];
    if (!text || !a || !f || a.type !== text || f.type !== text) return null;
    return f.index > a.index ? { line: owner, from: a.index, to: f.index } : null;
  }
  const t = resolveText(song, range);
  if (!t) return null;
  const { line, lane } = laneOfText(song, t.line);
  return line < 0 ? null : { line, lane, from: t.from, to: t.to };
}

/** Нова примітка на символах `from…to` доріжки рядка `ln`. Викликати в транзакції. */
export function addNote(
  song: Song,
  ln: number,
  lane: LaneType,
  from: number,
  to: number,
  note: NoteFields,
) {
  const holder = cellSlot(song, layout(song)[ln].line, lane) ? layout(song)[ln].line : textLines(song)[textOfLane(song, ln, lane)].line;
  notesOf(holder, lane).set(note.id, { ...note, ...noteRange(song, ln, lane, from, to) });
}

/**
 * Видалити примітку очима `audience` (`NOTE-25`): з адресатів зникають ті,
 * чиїми очима дивимось (у смузі — той, з чиєї доріжки); не лишилось нікого —
 * примітка зникає. Викликати в транзакції.
 */
export function removeNote(line: Line, lane: LaneType, note: NoteRecord, audience: Audience) {
  const rest = note.visibleFor.filter((nick) => !audience.includes(nick));
  if (rest.length) notesOf(line, lane).set(note.id, { ...note, visibleFor: rest });
  else notesOf(line, lane).delete(note.id);
}

/** Скільки людей бачить примітку поза `audience` — «+N» на картці (`NOTE-31`). */
export const othersSeeing = (note: NoteRecord, audience: Audience) => note.visibleFor.filter((nick) => !audience.includes(nick)).length;

/** Змінити поля запису примітки: колір, текст, адресати (`NOTE-4`, `NOTE-37`, `NOTE-42`). Викликати в транзакції. */
export function updateNote(line: Line, lane: LaneType, id: string, patch: Partial<Pick<NoteRecord, "color" | "body" | "visibleFor">>) {
  const notes = notesOf(line, lane);
  const note = notes.get(id);
  if (note) notes.set(id, { ...note, ...patch });
}

/** Лише поля примітки — без позначки й часу. */
export const fieldsOf = ({ id, author, visibleFor, color, body, t }: NoteRecord): NoteFields => ({ id, author, visibleFor, color, body, ...(t !== undefined && { t }) });

/**
 * Нова область примітки (`NOTE-43`): та сама примітка — колір, адресати, автор,
 * текст — на символах `from…to` доріжки рядка `ln`. Запис переїжджає в цей
 * рядок і доріжку; головний знову текст (час, якщо був, — геть). Викликати в транзакції.
 */
export function moveNoteTo(song: Song, holder: Line, lane: LaneType, id: string, ln: number, toLane: LaneType, from: number, to: number) {
  const note = notesOf(holder, lane).get(id);
  if (!note) return;
  notesOf(holder, lane).delete(id);
  addNote(song, ln, toLane, from, to, fieldsOf(note));
}

/**
 * Позначка в спільному тексті від `a` до `f` (рядок тексту й символ) — і
 * крізь рядки (ADR-0022): початок прив'язаний до першого позначеного символу,
 * кінець — до останнього.
 */
export function textRange(song: Song, a: Pos, f: Pos): TextRange {
  const tls = textLines(song);
  const from = tls[a.line].at + 1 + a.offset;
  const to = tls[f.line].at + 1 + f.offset;
  const quote = tls
    .slice(a.line, f.line + 1)
    .map((t, i) => t.text.slice(i === 0 ? a.offset : 0, a.line + i === f.line ? f.offset : undefined))
    .join("\n");
  return { anchor: rel(song.text, from, 0), focus: rel(song.text, to, -1), quote };
}

/** Нова примітка на тексті від `a` до `f` — і крізь рядки. Запис — на маркері рядка тексту `a`. Викликати в транзакції. */
export function addNoteText(song: Song, a: Pos, f: Pos, note: NoteFields) {
  notesOf(textLines(song)[a.line].line, "words").set(note.id, { ...note, ...textRange(song, a, f), across: true });
}

/** Нова область примітки на тексті від `a` до `f` (`NOTE-43`, і крізь рядки); головний знову текст. Викликати в транзакції. */
export function moveNoteText(song: Song, holder: Line, lane: LaneType, id: string, a: Pos, f: Pos) {
  const note = notesOf(holder, lane).get(id);
  if (!note) return;
  notesOf(holder, lane).delete(id);
  addNoteText(song, a, f, fieldsOf(note));
}

/** Примітка до тексту пісні за id і маркер, що її несе (запис переїжджає, тож шукаємо щоразу). */
export function findNote(song: Song, id: string): { holder: Line; note: NoteRecord } | null {
  for (const t of textLines(song)) {
    const note = notesOf(t.line, "words")?.get(id);
    if (note) return { holder: t.line, note: withCurrentKeys(note) };
  }
  return null;
}

/**
 * Записи приміток до тексту з часом (`span`) — на всіх маркерах. Читає
 * документ наживо (без `textLines`): правила рядків кличуть це посеред своєї
 * транзакції, коли маркери щойно додано чи перенесено.
 */
export function spannedNotes(song: Song): { map: Y.Map<NoteRecord>; note: NoteRecord & { span: NoteSpan } }[] {
  const out: { map: Y.Map<NoteRecord>; note: NoteRecord & { span: NoteSpan } }[] = [];
  for (const { insert } of song.text.toDelta() as { insert: unknown }[]) {
    if (!(insert instanceof Y.Map)) continue;
    const map = notesOf(insert as Line, "words");
    map?.forEach((note) => note.span && out.push({ map, note: note as NoteRecord & { span: NoteSpan } }));
  }
  return out;
}
