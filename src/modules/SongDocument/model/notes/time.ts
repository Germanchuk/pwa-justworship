/**
 * Примітка в двох координатах (ADR-0022, Герман 2026-12-15): позначка в тексті
 * пісні (аркуш) і проміжок часу на доріжках адресатів у смузі.
 *
 * Головна — та, у якій межі правили останніми:
 *  - правили в аркуші (чи примітка давня) — головний **текст**, час з нього
 *    пропорційно: основа — слова рядка (символ `i` з `n` — `i/n` довжини
 *    рядка), акорди мають ті самі стовпчики, що й слова під ними; рядок лише
 *    з акордів — за акордами; акорди й структурні примітки між межами —
 *    транзитом. Позначено лише структурну примітку — уся її секція (до
 *    наступної структурної);
 *  - правили в смузі — головний **час** (`span`, межі як у задуму, на сітці),
 *    а позначку в тексті з нього переписано до найближчих літер: аркуш бачить
 *    новий проміжок (і давній застосунок теж).
 *
 * Правка слів чи тактів пісні головну не міняє: друга координата щоразу
 * рахується з головної.
 */
import * as Y from "yjs";
import { lineTicks } from "../cells";
import { edgeAt, LINE_END, resolveEdges, resolveSpan, type PlanAt } from "../dynamics";
import { readMeta } from "../meta";
import { layout, lineKind, lineOfIndex, textLines } from "../read";
import type { Line, LineAt, Pos, Song } from "../song";
import { fieldsOf, notesOf, textRange, type NoteFields, type NoteRecord, type TextNote } from "./marks";

/** Проміжок часу пісні: рядки пісні й тіки від їхнього початку. */
export type Span = { start: PlanAt; end: PlanAt };
/** Шматок позначки в рядку тексту `tl`: символи `from…to`. */
export type TextPiece = { tl: number; from: number; to: number };
/** Де примітка: у часі (`null` — у пісні немає часу, де вона) і шматки в тексті. */
export type Placement = { span: Span | null; pieces: TextPiece[] };

/**
 * Пропорція рядка пісні `ln`: його довжина в тіках, ширина в символах і рядок
 * тексту, що несе цю ширину — слова, а без слів — акорди.
 */
function rowGeo(song: Song, lines: readonly LineAt[], ln: number) {
  const l = lines[ln];
  const len = lineTicks(l.line, readMeta(song.doc).timeSignature);
  const wordsTl = l.texts === 2 ? l.first + 1 : l.words ? l.first : -1;
  if (wordsTl >= 0 && l.words.length) return { len, width: l.words.length, tl: wordsTl };
  const chordsTl = textLines(song)[l.first]?.kind === "chords" ? l.first : -1;
  return { len, width: chordsTl >= 0 ? l.chords.length : 0, tl: chordsTl };
}

/** Стовпчик → тік: пропорційно; кінець на краю рядка — «до кінця рядка». */
function tickOf(len: number, width: number, col: number, side: "start" | "end") {
  if (!width || !len) return side === "start" ? 0 : LINE_END;
  if (side === "end" && col >= width) return LINE_END;
  return Math.round((Math.min(Math.max(col, 0), width) / width) * len);
}

/** Тік → стовпчик: початок — униз, кінець — угору, тож позначка не буває порожньою. */
function colOf(len: number, width: number, tick: number, side: "start" | "end") {
  if (!width) return 0;
  if (!len) return side === "start" ? 0 : width;
  const x = (Math.min(Math.max(tick, 0), len) / len) * width;
  return side === "start" ? Math.floor(x) : Math.ceil(x);
}

/**
 * Межі позначки в тексті: рядок тексту й символ першого й останнього
 * позначеного. Давня (не `across`) — лише в рядку першого символу, як і
 * раніше. `null` — позначене зникло.
 */
export function textEnds(song: Song, note: TextNote): { a: Pos; f: Pos } | null {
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

/**
 * Шматки позначки в тексті. В одному рядку тексту — рівно позначене (і в
 * акордах, і на структурній примітці). Крізь рядки — слова кожного рядка пісні
 * між межами (без слів — акорди), на тих самих стовпчиках; структурні примітки
 * й порожні — транзитом.
 */
function piecesOfText(song: Song, lines: readonly LineAt[], { a, f }: { a: Pos; f: Pos }): TextPiece[] {
  if (a.line === f.line) return [{ tl: a.line, from: a.offset, to: f.offset }];
  const rowOf = rowsOfText(lines);
  const [ra, rf] = [rowOf[a.line], rowOf[f.line]];
  const out: TextPiece[] = [];
  for (let ln = ra; ln <= rf; ln++) {
    if (lineKind(lines[ln]) !== "segment") continue;
    const { width, tl } = rowGeo(song, lines, ln);
    if (tl < 0) continue;
    const from = ln === ra ? Math.min(a.offset, width) : 0;
    const to = ln === rf ? Math.min(f.offset, width) : width;
    if (to > from) out.push({ tl, from, to });
  }
  if (!out.length) {
    // Лише структурні й порожні — позначене там, де воно є.
    const t = textLines(song)[a.line];
    if (t.text.length > a.offset) out.push({ tl: a.line, from: a.offset, to: t.text.length });
  }
  return out;
}

/** Час позначки в тексті (`Placement.span`): пропорційно за словами; лише структурна — її секція. */
function spanOfText(song: Song, lines: readonly LineAt[], { a, f }: { a: Pos; f: Pos }): Span | null {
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
  const at = (ln: number, col: number, side: "start" | "end"): PlanAt => {
    const g = rowGeo(song, lines, ln);
    return { ln, tick: tickOf(g.len, g.width, col, side) };
  };
  const start = kind(ra) === "segment" ? at(ra, a.offset, "start") : { ln: ra + 1, tick: 0 };
  const end = kind(rf) === "segment" ? at(rf, f.offset, "end") : { ln: rf - 1, tick: LINE_END };
  return resolveSpan(song, start, end, lines);
}

/** Шматки тексту проміжку часу: у кожному рядку пісні — його слова (без слів — акорди) пропорційно, до найближчих літер. */
export function piecesOfSpan(song: Song, { start, end }: Span, lines: readonly LineAt[] = layout(song)): TextPiece[] {
  const out: TextPiece[] = [];
  for (let ln = start.ln; ln <= end.ln; ln++) {
    if (lineKind(lines[ln]) !== "segment") continue;
    const { len, width, tl } = rowGeo(song, lines, ln);
    if (tl < 0) continue;
    const from = ln === start.ln ? colOf(len, width, start.tick, "start") : 0;
    const to = ln === end.ln ? colOf(len, width, end.tick, "end") : width;
    if (to > from) out.push({ tl, from, to });
  }
  return out;
}

/**
 * Де примітка до тексту зараз — у часі й у тексті; `null` — позначене зникло.
 * Головний час, а його в пісні вже немає (склеїли рядки — такти другого стали
 * словами, ADR-0013), — місце з тексту: позначку переписано з часу, коли його
 * правили, і вона жива.
 */
export function placeNote(song: Song, note: TextNote, lines: readonly LineAt[] = layout(song)): Placement | null {
  if (note.lead === "time" && note.span) {
    const span = resolveEdges(song, note.span.start, note.span.end, lines);
    const pieces = span ? piecesOfSpan(song, span, lines) : [];
    if (span && pieces.length) return { span, pieces };
  }
  const ends = textEnds(song, note);
  if (!ends) return null;
  const pieces = piecesOfText(song, lines, ends);
  return pieces.length ? { span: spanOfText(song, lines, ends), pieces } : null;
}

// ── Запис зі смуги ─────────────────────────────────────────────────────────

/**
 * Запис примітки, межі якої поставили в смузі: час головний, а позначку в
 * тексті переписано з нього (до найближчих літер). Без тексту в проміжку
 * (рядки лише з клітинковими доріжками) — порожня позначка на початку рядка.
 * Повертає маркер, що несе запис.
 */
function writeSpan(song: Song, fields: NoteFields, span: Span): Line {
  const lines = layout(song);
  const tls = textLines(song);
  const pieces = piecesOfSpan(song, span, lines);
  const first = pieces[0];
  const last = pieces[pieces.length - 1];
  const a = first ? { line: first.tl, offset: first.from } : { line: lines[span.start.ln].first, offset: 0 };
  const f = last ? { line: last.tl, offset: last.to } : a;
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
