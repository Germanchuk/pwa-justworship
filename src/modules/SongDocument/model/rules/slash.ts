/** Друк із правилом «/»: перед `/` структурної примітки нічого не вставити. */
import { textLine } from "../read";
import type { Pos, Song } from "../song";
import { insertIn } from "../write";

/**
 * `/` на початку рядка робить його структурною приміткою — і порожнього, і
 * рядка зі словами чи акордами: так мітка частини з вставленого тексту
 * («Куплет 1:») стає приміткою, коли перед нею дописати `/` (`SONG-58`,
 * `SONG-72`). Перед `/` примітки нічого не вставити. Деінде `/` — звичайний
 * символ (`D/F#`). До 2026-12-10 `/` друкувався лише в порожньому рядку —
 * залишок моделі до вільних рядків (ADR-0013), що суперечив `SONG-72`.
 */
export function slashAllowed(song: Song, at: Pos) {
  return at.offset !== 0 || textLine(song, at.line).kind !== "note";
}

export function insertText(song: Song, at: Pos, text: string): Pos | null {
  if (!slashAllowed(song, at)) return null;
  insertIn(song, at, text);
  return { ...at, offset: at.offset + text.length };
}
