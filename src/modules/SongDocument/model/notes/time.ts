/**
 * Примітка в двох координатах (ADR-0022, ADR-0023): позначка в тексті пісні
 * (аркуш) і проміжок часу на доріжках адресатів у смузі.
 *
 * Головну вибирає **сітка** — такти рядка акордів (ADR-0023, Герман 2026-12-19):
 *  - обидва крайні рядки мають сітку — головний **час**: записаний правкою в
 *    смузі (`lead: "time"`, `span`) або виведений з позначки — місце в акордах
 *    точно за тактами (`chordKnots`), у словах пропорційно (символ `i` з `n` —
 *    `i/n` довжини рядка);
 *  - бодай один без сітки — головний **текст**; записаний час тоді не
 *    читається (позначку в словах переписано, коли його правили).
 * Позначено лише структурну примітку — уся її секція (до наступної структурної).
 *
 * Показ (`NOTE-51`, Герман 2026-12-19):
 *  - головний час — між межами всі рядки тексту (акорди, слова, структурні
 *    примітки), на крайніх акорди за тактами, слова пропорційно; в одному
 *    рядку пісні — лише акорди (сховані — слова);
 *  - головний текст — рівно виділене, як у текстовому редакторі: від першого
 *    позначеного символу до останнього, рядки тексту між ними цілком.
 * Позначка зі смуги бере й акорди: від акордів першого рядка до слів
 * останнього (`markOfSpan`), тож картка — над акордами.
 *
 * Відкриття пісні нічого не переписує: головну визначає читання.
 */
import * as Y from "yjs";
import { chordKnots } from "../bars";
import { lineTicks, pulseTicks } from "../cells";
import { edgeAt, LINE_END, resolveEdges, resolveSpan, type PlanAt } from "../dynamics";
import { readMeta } from "../meta";
import { layout, lineKind, lineOfIndex, textLines } from "../read";
import type { Line, LineAt, Pos, Song } from "../song";
import { fieldsOf, notesOf, textRange, type NoteFields, type NoteRecord, type TextNote } from "./marks";

/** Проміжок часу пісні: рядки пісні й тіки від їхнього початку. */
export type Span = { start: PlanAt; end: PlanAt };
/** Шматок позначки в рядку тексту `tl`: символи `from…to`. */
export type TextPiece = { tl: number; from: number; to: number };
/** Межі позначки в тексті: рядок тексту й символ першого й останнього позначеного. */
export type TextEnds = { a: Pos; f: Pos };
/**
 * Де примітка: у часі (`null` — у пісні немає часу, де вона), шматки в тексті
 * й межі позначки (`null` — позначене в тексті зникло).
 */
export type Placement = { span: Span | null; pieces: TextPiece[]; ends: TextEnds | null };

type Side = "start" | "end";
type Row = "chords" | "words";
/** Чи показано підрядок `row` рядка пісні `ln` (сховані доріжки — `NOTE-51`). */
export type RowShown = (ln: number, row: Row) => boolean;

// ── Рядок пісні: тексти й сітка ────────────────────────────────────────────

/** Рядки тексту рядка пісні: акорди й слова (−1 — немає). Структурна примітка — у словах. */
function rowsOf(song: Song, l: LineAt): Record<Row, number> {
  const tls = textLines(song);
  const out = { chords: -1, words: -1 };
  for (let i = 0; i < l.texts; i++) out[tls[l.first + i]?.kind === "chords" ? "chords" : "words"] = l.first + i;
  return out;
}

const rowOfText = (song: Song, tl: number): Row => (textLines(song)[tl]?.kind === "chords" ? "chords" : "words");

/** Довжина рядка пісні в тіках; 0 — сітки немає (рядок без тактів, структурна примітка, порожній). */
const lenOf = (song: Song, l: LineAt) => (lineKind(l) === "segment" ? lineTicks(l.line, readMeta(song.doc).timeSignature) : 0);

/** Вузли часу рядка акордів: тік і символ (`chordKnots`), у порядку тексту. */
function knotsOf(song: Song, l: LineAt) {
  const ts = readMeta(song.doc).timeSignature;
  const pt = pulseTicks(ts);
  return chordKnots(l.chords, ts).map((k) => ({ t: Math.round(k.pulse * pt), c: k.char }));
}

/**
 * Тік → символ рядка акордів, точно за тактами. На долі, де стоїть кілька
 * вузлів, початок бере найправіший (сам акорд, без риски перед ним), кінець —
 * найлівіший (кінець останнього слота); між вузлами — лінійно. Початок рядка —
 * з першого символу, кінець рядка — до останнього.
 */
function chordCol(song: Song, l: LineAt, len: number, tick: number, side: Side): number {
  const width = l.chords.length;
  if (!len || (side === "start" ? tick <= 0 : tick >= len)) return side === "start" ? 0 : width;
  const knots = knotsOf(song, l);
  const exact = knots.filter((k) => k.t === tick).map((k) => k.c);
  if (exact.length) return side === "start" ? Math.max(...exact) : Math.min(...exact);
  const prev = knots.filter((k) => k.t < tick).pop();
  const next = knots.find((k) => k.t > tick);
  if (!prev || !next) return side === "start" ? 0 : width;
  const x = prev.c + ((tick - prev.t) / (next.t - prev.t)) * (next.c - prev.c);
  return side === "start" ? Math.floor(x) : Math.ceil(x);
}

/** Символ рядка акордів → тік, точно за тактами; до першого такту — початок рядка, за останнім — кінець. */
function chordTick(song: Song, l: LineAt, len: number, col: number, side: Side): number {
  if (!len) return side === "start" ? 0 : LINE_END;
  const knots = knotsOf(song, l);
  if (!knots.length || col <= knots[0].c) return 0;
  if (col >= knots[knots.length - 1].c) return side === "start" ? len : LINE_END;
  const exact = knots.filter((k) => k.c === col).map((k) => k.t);
  if (exact.length) return side === "start" ? Math.max(...exact) : Math.min(...exact);
  const prev = knots.filter((k) => k.c < col).pop()!;
  const next = knots.find((k) => k.c > col)!;
  return Math.round(prev.t + ((col - prev.c) / (next.c - prev.c)) * (next.t - prev.t));
}

/** Стовпчик слів → тік: пропорційно; кінець на краю рядка — «до кінця рядка». */
function tickOf(len: number, width: number, col: number, side: Side) {
  if (!width || !len) return side === "start" ? 0 : LINE_END;
  if (side === "end" && col >= width) return LINE_END;
  return Math.round((Math.min(Math.max(col, 0), width) / width) * len);
}

/** Тік → стовпчик слів: початок — униз, кінець — угору, тож позначка не буває порожньою. */
function colOf(len: number, width: number, tick: number, side: Side) {
  if (!width) return 0;
  if (!len) return side === "start" ? 0 : width;
  const x = (Math.min(Math.max(tick, 0), len) / len) * width;
  return side === "start" ? Math.floor(x) : Math.ceil(x);
}

/** Тік місця в рядку тексту `row`: в акордах — за тактами, у словах — пропорційно. */
const tickAt = (song: Song, l: LineAt, len: number, row: Row, col: number, side: Side) =>
  row === "chords" ? chordTick(song, l, len, col, side) : tickOf(len, l.words.length, col, side);

// ── Межі в тексті ──────────────────────────────────────────────────────────

/**
 * Межі позначки в тексті: рядок тексту й символ першого й останнього
 * позначеного. Давня (не `across`) — лише в рядку першого символу, як і
 * раніше. `null` — позначене зникло.
 */
export function textEnds(song: Song, note: TextNote): TextEnds | null {
  const at = (json: unknown) => Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(json), song.doc);
  const A = at(note.anchor);
  const F = at(note.focus);
  if (!A || !F || A.type !== song.text || F.type !== song.text) return null;
  const tls = textLines(song);
  const ta = lineOfIndex(tls, A.index);
  let tf = lineOfIndex(tls, F.index);
  if (ta < 0 || tf < 0) return null;
  if (!note.across && tf > ta) tf = ta;
  const a = { line: ta, offset: Math.max(A.index, tls[ta].at + 1) - tls[ta].at - 1 };
  const f = { line: tf, offset: Math.min(F.index, tls[tf].at + 1 + tls[tf].text.length) - tls[tf].at - 1 };
  return tf > ta || f.offset > a.offset ? { a, f } : null;
}

/** Номер рядка пісні для кожного рядка тексту. */
const rowsOfText = (lines: readonly LineAt[]) => {
  const out: number[] = [];
  lines.forEach((l, ln) => {
    for (let i = 0; i < l.texts; i++) out[l.first + i] = ln;
  });
  return out;
};

// ── Показ: шматки позначки (`NOTE-51`) ─────────────────────────────────────

/** Межа в крайньому рядку: символ для кожного його рядка тексту. */
type EdgeCols = (row: Row) => number;

/** Межа з часу: у рядку з сіткою акорди — за тактами, слова — пропорційно; без сітки — край рядка. */
const colsOfTick =
  (song: Song, l: LineAt, tick: number, side: Side): EdgeCols =>
  (row) => {
    const len = lenOf(song, l);
    return row === "chords" ? chordCol(song, l, len, tick, side) : colOf(len, l.words.length, tick, side);
  };

/**
 * Шматки рядків пісні `ra…rf`: у кожному всі рядки тексту, у крайніх — від і
 * до своїх меж; `only` — лише цей підрядок (примітка в одному рядку пісні).
 */
function piecesOf(song: Song, lines: readonly LineAt[], ra: number, rf: number, from: EdgeCols, to: EdgeCols, only?: Row): TextPiece[] {
  const tls = textLines(song);
  const out: TextPiece[] = [];
  for (let ln = ra; ln <= rf; ln++) {
    const rows = rowsOf(song, lines[ln]);
    for (const row of only ? [only] : (["chords", "words"] as const)) {
      const tl = rows[row];
      if (tl < 0) continue;
      const width = tls[tl].text.length;
      const a = Math.max(0, Math.min(ln === ra ? from(row) : 0, width));
      const b = Math.max(0, Math.min(ln === rf ? to(row) : width, width));
      if (b > a) out.push({ tl, from: a, to: b });
    }
  }
  return out;
}

/**
 * Шматки позначки в тексті — рівно виділене, як у текстовому редакторі: від
 * першого позначеного символу до останнього, рядки тексту між ними цілком.
 * Позначили слова — акорди над першим рядком не підсвічено (Герман 2026-12-19).
 */
function piecesOfText(song: Song, { a, f }: TextEnds): TextPiece[] {
  const tls = textLines(song);
  const out: TextPiece[] = [];
  for (let tl = a.line; tl <= f.line; tl++) {
    const from = tl === a.line ? a.offset : 0;
    const to = tl === f.line ? f.offset : tls[tl].text.length;
    if (to > from) out.push({ tl, from, to });
  }
  return out;
}

/**
 * Шматки тексту проміжку часу: усі рядки тексту між межами; у крайніх акорди —
 * за тактами, слова — пропорційно. В одному рядку пісні — лише акорди (там
 * сітка), а коли їх сховано — слова.
 */
export function piecesOfSpan(song: Song, { start, end }: Span, lines: readonly LineAt[] = layout(song), shown: RowShown = () => true): TextPiece[] {
  const one = start.ln === end.ln;
  const only: Row | undefined = !one ? undefined : shown(start.ln, "chords") || rowsOf(song, lines[start.ln]).words < 0 ? "chords" : "words";
  return piecesOf(song, lines, start.ln, end.ln, colsOfTick(song, lines[start.ln], start.tick, "start"), colsOfTick(song, lines[end.ln], end.tick, "end"), only);
}

// ── Час позначки ───────────────────────────────────────────────────────────

/** Час позначки в тексті (`Placement.span`): в акордах — за тактами, у словах — пропорційно; лише структурна — її секція. */
function spanOfText(song: Song, lines: readonly LineAt[], { a, f }: TextEnds): Span | null {
  const rowOf = rowsOfText(lines);
  const [ra, rf] = [rowOf[a.line], rowOf[f.line]];
  const kind = (ln: number) => lineKind(lines[ln]);
  let segments = false;
  let section = -1;
  for (let ln = ra; ln <= rf; ln++) {
    if (kind(ln) === "segment") segments = true;
    if (kind(ln) === "note") section = ln;
  }
  if (!segments) {
    // Позначено лише структурну примітку — уся частина під нею, до наступної.
    if (section < 0) return null;
    let next = section + 1;
    while (next < lines.length && kind(next) !== "note") next++;
    return resolveSpan(song, { ln: section + 1, tick: 0 }, { ln: next - 1, tick: LINE_END }, lines);
  }
  const at = (ln: number, p: Pos, side: Side): PlanAt => {
    const l = lines[ln];
    return { ln, tick: tickAt(song, l, lenOf(song, l), rowOfText(song, p.line), p.offset, side) };
  };
  const start = kind(ra) === "segment" ? at(ra, a, "start") : { ln: ra + 1, tick: 0 };
  const end = kind(rf) === "segment" ? at(rf, f, "end") : { ln: rf - 1, tick: LINE_END };
  return resolveSpan(song, start, end, lines);
}

/**
 * Де примітка до тексту зараз — у часі й у тексті; `null` — позначене зникло.
 * Записаний у смузі час читається, поки крайні рядки мають сітку; сітка
 * зникла (стерли такти, склеїли рядки — такти другого стали словами,
 * ADR-0013) — місце з позначки: її переписано з часу, коли його правили.
 */
export function placeNote(song: Song, note: TextNote, lines: readonly LineAt[] = layout(song), shown: RowShown = () => true): Placement | null {
  const ends = textEnds(song, note);
  if (note.lead === "time" && note.span) {
    const span = resolveEdges(song, note.span.start, note.span.end, lines);
    if (span && lenOf(song, lines[span.start.ln]) && lenOf(song, lines[span.end.ln])) {
      const pieces = piecesOfSpan(song, span, lines, shown);
      if (pieces.length) return { span, pieces, ends };
    }
  }
  if (!ends) return null;
  const pieces = piecesOfText(song, ends);
  return pieces.length ? { span: spanOfText(song, lines, ends), pieces, ends } : null;
}

// ── Запис зі смуги ─────────────────────────────────────────────────────────

/**
 * Позначка в тексті для проміжку часу — те, що бачить давній застосунок і що
 * лишається, коли сітка зникне. Виділене зі смуги бере й акорди (Герман
 * 2026-12-19): від акордів першого рядка (за тактами) до слів останнього
 * (пропорційно) — і в одному рядку, тож Enter у словах тягне примітку й на
 * нову частину, як задум. Рядок без слів — до акордів. `null` — у проміжку
 * немає тексту.
 */
function markOfSpan(song: Song, { start, end }: Span, lines: readonly LineAt[]): TextEnds | null {
  const segs: number[] = [];
  for (let ln = start.ln; ln <= end.ln; ln++) if (lineKind(lines[ln]) === "segment") segs.push(ln);
  if (!segs.length) return null;
  const edge = (ln: number, want: Row, side: Side): Pos | null => {
    const rows = rowsOf(song, lines[ln]);
    const row = rows[want] >= 0 ? want : want === "words" ? "chords" : "words";
    if (rows[row] < 0) return null;
    const tick = side === "start" ? (ln === start.ln ? start.tick : 0) : ln === end.ln ? end.tick : LINE_END;
    return { line: rows[row], offset: colsOfTick(song, lines[ln], tick, side)(row) };
  };
  const [first, last] = [segs[0], segs[segs.length - 1]];
  const a = edge(first, "chords", "start");
  const f = edge(last, "words", "end");
  return a && f && (f.line > a.line || f.offset > a.offset) ? { a, f } : null;
}

/**
 * Запис примітки, межі якої поставили в смузі: час головний, а позначку в
 * тексті переписано з нього (`markOfSpan`). Без тексту в проміжку (рядки лише
 * з клітинковими доріжками) — порожня позначка на початку рядка. Повертає
 * маркер, що несе запис.
 */
function writeSpan(song: Song, fields: NoteFields, span: Span): Line {
  const lines = layout(song);
  const tls = textLines(song);
  const mark = markOfSpan(song, span, lines);
  const a = mark?.a ?? { line: lines[span.start.ln].first, offset: 0 };
  const f = mark?.f ?? a;
  const holder = tls[a.line].line;
  notesOf(holder, "words").set(fields.id, {
    ...fields,
    ...textRange(song, a, f),
    across: true,
    lead: "time",
    span: { start: edgeAt(lines, span.start), end: edgeAt(lines, span.end) },
  });
  return holder;
}

/** Нова примітка з часом `span` (смуга, доріжка адресата). Повертає маркер запису. Викликати в транзакції. */
export const addNoteSpan = (song: Song, span: Span, fields: NoteFields): Line => writeSpan(song, fields, span);

/** Нові межі примітки в часі (смуга): час стає головним. Повертає маркер запису. Викликати в транзакції. */
export function setNoteSpan(song: Song, holder: Line, id: string, span: Span): Line | null {
  const note = notesOf(holder, "words")?.get(id) as NoteRecord | undefined;
  if (!note) return null;
  notesOf(holder, "words").delete(id);
  return writeSpan(song, fieldsOf(note), span);
}
