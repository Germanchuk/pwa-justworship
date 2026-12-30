/**
 * Патерн (`PAT-1`) — такти, які користувач зберіг у свою бібліотеку, щоб
 * будувати з них партію. Належить користувачу, а не гурту чи пісні: у пісню
 * кладеться копія, і зв'язку з бібліотекою в ній немає (ADR-0046).
 *
 * Тут лише дані й правила: ні React, ні мережі, ні документа пісні.
 */
import { INSTRUMENTS, type PatternInstrument } from "./instruments";

/** Нота такту: `time` — тік від початку такту; що значать `line` і `value`, знає інструмент. */
export type PatternNote = { time: number; line: number; value: string };
export type PatternBar = { notes: readonly PatternNote[] };

/** Патерн, якого ще немає в бібліотеці. `timeSignature` — розмір пісні, з якої він узятий. */
export type PatternDraft = { name: string; instrument: PatternInstrument; timeSignature: string; bars: readonly PatternBar[] };
export type Pattern = PatternDraft & { id: number };

/** Найдовша назва й найбільше тактів — як на сервері (`be: api/pattern/utils/pattern.js`). */
export const NAME_MAX = 40;
export const BARS_MAX = 16;

/** Такт, з якого роблять патерн чи який упізнають: ноти й довжина в тіках. */
export type SongBar = { ticks: number; notes: readonly PatternNote[] };

/**
 * Виділені такти → патерн без назви (`PAT-2`), або чому не вийде. `barTicks` —
 * повний такт пісні: неповний у патерн не годиться, бо в повний такт він не ляже.
 */
export function draftFrom(instrument: PatternInstrument, timeSignature: string, barTicks: number, bars: readonly SongBar[]): Omit<PatternDraft, "name"> | { problem: string } {
  if (bars.some((b) => b.ticks !== barTicks)) return { problem: "Патерн складається з цілих тактів, а серед виділених є неповний." };
  if (bars.length > BARS_MAX) return { problem: `У патерні — не більше ${BARS_MAX} тактів.` };
  const { normalize } = INSTRUMENTS[instrument];
  const clean = bars.map((b) => ({ notes: normalize(b.notes) }));
  if (clean.every((b) => b.notes.length === 0)) return { problem: "Виділені такти порожні." };
  return { instrument, timeSignature, bars: clean };
}
