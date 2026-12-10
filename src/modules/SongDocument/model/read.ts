/**
 * Читання моделі: рядки тексту (вертикальний редактор) і рядки пісні, що з
 * них виводяться (смуга, час, доріжки) — ADR-0013.
 */
import * as Y from "yjs";

import { isChordsLine } from "#utils/keyUtils";
import { memoOnDoc } from "./memo";
import { LaneType, Line, LineAt, LineKind, Song, TextKind, TextLine } from "./song";

/**
 * Вид рядка тексту — з вмісту: нічого — порожній, `/…` — примітка, самі
 * акорди — акорди, решта — слова. Розпізнавач знає лише акорди `A`…`G`, тож
 * перед ним рядок вирівнюється: `H` (українське «сі») читається як `B`,
 * дужки навколо акордів (`(D/F#)`), повтори (`x2`, `(x2)`) і невидимі
 * символи (нульової ширини) не роблять рядок словами.
 */
export function textKind(text: string): TextKind {
  if (!text) return "empty";
  if (text.startsWith("/")) return "note";
  const plain = text
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/(^|\s)\(?[xх×]\d+\)?(?=\s|$)/gi, "$1")
    .replace(/[()]/g, " ")
    .replace(/(^|[\s|/])H/g, "$1B");
  return plain.trim() && isChordsLine(plain) ? "chords" : "words";
}

/**
 * Рядки тексту по порядку: маркер, де він стоїть, текст і вид. Запам'ятовані
 * на ревізію документа (`memo.ts`) і заморожені — не змінювати.
 */
export const textLines = (song: Song): TextLine[] => textLinesOf(song.text);

const textLinesOf = memoOnDoc((text: Y.Text) => {
  const out: { line: Line; at: number; text: string; kind: TextKind }[] = [];
  let pos = 0;
  for (const { insert } of text.toDelta() as { insert: string | Line }[]) {
    if (typeof insert === "string") {
      // Текст до першого маркера правила не створюють; якщо він є — він нічий.
      if (out.length) out[out.length - 1].text += insert;
      pos += insert.length;
    } else {
      out.push({ line: insert, at: pos, text: "", kind: "empty" });
      pos += 1;
    }
  }
  out.forEach((l) => {
    l.kind = textKind(l.text);
    Object.freeze(l);
  });
  return Object.freeze(out) as TextLine[];
});

/**
 * Рядки пісні по порядку (ADR-0013): рядок акордів і рядок слів одразу під
 * ним — один рядок пісні, будь-який інший рядок тексту — рядок пісні сам.
 * Головний маркер (`line`) — рядка слів, без слів — рядка акордів: на ньому
 * доріжки, довжина й межі задумів. Запам'ятовані й заморожені.
 */
export const layout = (song: Song): LineAt[] => layoutOf(song.text);

const layoutOf = memoOnDoc((text: Y.Text) => {
  const tls = textLinesOf(text);
  const out: LineAt[] = [];
  for (let i = 0; i < tls.length; i++) {
    const t = tls[i];
    const pair = t.kind === "chords" && tls[i + 1]?.kind === "words";
    const head = pair ? tls[i + 1] : t;
    out.push(
      Object.freeze({
        line: head.line,
        at: head.at,
        first: i,
        texts: pair ? 2 : 1,
        chords: pair || t.kind === "chords" ? t.text : legacyChords(t.line),
        words: t.kind === "chords" && !pair ? "" : head.text,
      }),
    );
    if (pair) i++;
  }
  return Object.freeze(out) as LineAt[];
});

/**
 * Рядок пісні за його головним маркером (`undefined` — маркер не головний або
 * не в пісні): так довжину рядка (`lineLength`) читають за маркером.
 * Запам'ятований на ревізію документа.
 */
export const rowOfLine = (line: Line): LineAt | undefined => {
  const doc = line.doc;
  return doc ? headsOf(doc.getText("song")).get(line) : undefined;
};

const headsOf = memoOnDoc((text: Y.Text) => new Map(layoutOf(text).map((l) => [l.line, l] as const)));

/**
 * Акорди, записані ще доріжкою маркера (до перенесення, ADR-0013): читач їх
 * показує, поки скрипт не переніс їх у текст.
 */
const legacyChords = (line: Line) => laneText(line, "chords")?.toString() ?? "";

export const linesOf = (song: Song) => layout(song).map((l) => l.line);

export function lineAt(song: Song, ln: number): LineAt {
  const l = layout(song)[ln];
  if (!l) throw new Error(`songModel: рядка ${ln} немає`);
  return l;
}

export function textLine(song: Song, ln: number): TextLine {
  const l = textLines(song)[ln];
  if (!l) throw new Error(`songModel: рядка тексту ${ln} немає`);
  return l;
}

/** Рядок пісні, якому належить рядок тексту `tl` (−1 — такого немає). */
export function rowOfText(song: Song, tl: number): number {
  return layout(song).findIndex((r) => tl >= r.first && tl < r.first + r.texts);
}

/** Номер рядка тексту, якому належить місце `index` тексту пісні (−1 — до першого маркера). */
export function lineOfIndex(lines: readonly { at: number }[], index: number) {
  let ln = -1;
  while (ln + 1 < lines.length && lines[ln + 1].at < index) ln++;
  return ln;
}

export const laneMap = (line: Line, lane: LaneType) => line.get(lane) as Y.Map<unknown>;
/** Текст доріжки рядка (акорди чи додана текстова); `undefined` — це не текстова доріжка або слота ще немає. */
export const laneText = (line: Line, lane: LaneType) => {
  const text = (line.get(lane) as Y.Map<unknown> | undefined)?.get?.("text");
  return text instanceof Y.Text ? text : undefined;
};
/** id текстових доріжок рядка, крім слів (додані текстові; `chords` — лише давній запис). */
export function textSlotsOf(line: Line): string[] {
  const out: string[] = [];
  line.forEach((_, id) => laneText(line, id) && out.push(id));
  return out;
}
/** id клітинкових доріжок рядка (слоти з клітинками). */
export function cellSlotsOf(line: Line): string[] {
  const out: string[] = [];
  line.forEach((slot, id) => slot instanceof Y.Map && slot.has("cells") && out.push(id));
  return out;
}
/** Текст доріжки рядка пісні: `words`, `chords` або id доданої текстової. */
export const laneOf = (l: LineAt, lane: LaneType) =>
  lane === "words" ? l.words : lane === "chords" ? l.chords : laneText(l.line, lane)?.toString() ?? "";
export const laneString = (song: Song, ln: number, lane: LaneType) => laneOf(lineAt(song, ln), lane);

/** Вид рядка пісні: `/…` — структурна примітка, нічого ні в тексті, ні в доріжках — порожній, решта — відрізок. */
export function lineKind(l: LineAt): LineKind {
  if (l.words.startsWith("/")) return "note";
  if (!l.words && !l.chords && !filledLanes(l.line).length) return "empty";
  return "segment";
}

/** id доданих доріжок рядка, у яких щось є: текст доданих текстових, клітинки. */
export function filledLanes(line: Line): string[] {
  const out: string[] = [];
  line.forEach((slot, id) => {
    if (id === "chords" || !(slot instanceof Y.Map)) return;
    const text = slot.get("text");
    const cells = slot.get("cells");
    if ((text instanceof Y.Text && text.length > 0) || (cells instanceof Y.Map && cells.size > 0)) out.push(id);
  });
  return out;
}
