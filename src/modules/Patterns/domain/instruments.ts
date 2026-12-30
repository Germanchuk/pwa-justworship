/**
 * Інструменти, для яких є патерни. Новий редактор (гітара) додає сюди рядок:
 * що в такті звучить, а що — лише слід запису. Решта модуля про інструменти
 * не знає.
 */
import { TICKS } from "#modules/SongDocument/model/cells";
import type { PatternNote } from "./pattern";

type InstrumentRules = {
  /** Ноти такту так, як їх чує людина: однакове звучання — однакові ноти, в однаковому порядку. */
  normalize: (notes: readonly PatternNote[]) => PatternNote[];
};

/** Клітинка сітки ударних — 1/32 (`SONG-157`). */
const DRUM_STEP = TICKS / 32;

/** Удар ударних — ваншот у клітинці 1/32: де саме в ній він записаний, не видно (`SONG-157`). */
function drumHits(notes: readonly PatternNote[]): PatternNote[] {
  const cells = new Map(
    notes.map((n) => {
      const time = Math.floor(n.time / DRUM_STEP) * DRUM_STEP;
      return [`${time}/${n.line}`, { time, line: n.line, value: "o" }] as const;
    }),
  );
  return [...cells.values()].sort((a, b) => a.time - b.time || a.line - b.line);
}

export const INSTRUMENTS = {
  cajon: { normalize: drumHits },
} satisfies Record<string, InstrumentRules>;

export type PatternInstrument = keyof typeof INSTRUMENTS;

/** Чи є патерни в доріжки цього виду. */
export const hasPatterns = (kind: string): kind is PatternInstrument => kind in INSTRUMENTS;
