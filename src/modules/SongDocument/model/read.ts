/**
 * Читання моделі: рядки тексту (вертикальний редактор) і рядки пісні, що з
 * них виводяться (смуга, час, доріжки) — ADR-0013.
 */
import * as Y from "yjs";

import { isChord, isChordsLine } from "#utils/keyUtils";
import { memoOnDoc } from "./memo";
import { LaneType, Line, LineAt, LineKind, Song, TextKind, TextLine } from "./song";

/**
 * Розпізнавач знає лише акорди `A`…`G`, тож перед ним запис вирівнюється: `H`
 * (українське «сі») читається як `B`, дужки навколо акордів (`(D/F#)`) і
 * невидимі символи (нульової ширини) не заважають.
 */
const visible = (text: string) => text.replace(/[\u200B-\u200D\uFEFF]/g, "");
const plainChords = (text: string) =>
  visible(text)
    .replace(/[()]/g, " ")
    .replace(/(^|[\s|/])H/g, "$1B");

/** Чи знайомий запис із рядка акордів: акорд, крапка чи позначка (`_`, `!`); інакше — описка (`SONG-176`). */
export const isChordToken = (token: string) => token === "." || isChordsLine(plainChords(token).trim());
/** Чи це акорд — без крапок, `_` і `!`. */
export const isChordName = (token: string) => isChord(plainChords(token).trim());

/**
 * Вид рядка тексту — з вмісту (`SONG-57`): нічого — порожній, `/…` —
 * примітка, самі акорди — акорди, решта — слова. Повтори (`x2`, `(x2)`) не
 * роблять рядок словами. Рядок із `|` і хоча б одним акордом — теж акорди, хоч
 * би що ще в ньому стояло: описка часу не ламає (`SONG-176`). Самі крапки з
 * рискою (`. . |`) — кінець такту з попереднього рядка (`SONG-35`).
 */
export function textKind(text: string): TextKind {
  if (!text) return "empty";
  if (text.startsWith("/")) return "note";
  const plain = plainChords(visible(text).replace(/(^|\s)\(?[xх×]\d+\)?(?=\s|$)/gi, "$1"));
  if (!plain.trim()) return "words";
  if (isChordsLine(plain)) return "chords";
  if (!plain.includes("|")) return "words";
  return /^[\s|.]*\.[\s|.]*$/.test(plain) || plain.split(/[\s|.]+/).some(isChord) ? "chords" : "words";
}

/** Символи вирівнювання в словах — ставлять склад під акорд: `___` (`SONG-177`), відступ і пробіли, крім одного, між словами (`SONG-192`). Проміжки `[від, до)`. */
export const padsOf = (words: string): [number, number][] =>
  Array.from(words.matchAll(/_+|^ +| {2,}/g), (m) => [m.index + (m.index && m[0][0] === " " ? 1 : 0), m.index + m[0].length]);
/** Слова `[from, to)` без символів вирівнювання — коли акордів не видно (`DISP-13`). */
export function withoutPads(words: string, from = 0, to = words.length) {
  let [out, at] = ["", from];
  for (const [a, b] of padsOf(words)) if (b > at) [out, at] = [out + words.slice(at, Math.max(at, Math.min(a, to))), b];
  return out + words.slice(at, Math.max(at, to));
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

export const layoutOf = memoOnDoc((text: Y.Text) => {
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
