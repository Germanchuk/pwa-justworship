/**
 * Колір акордів (`SONG-132`, Герман 2026-12-10), однаковий в обох редакторах і
 * режимах: такти між рисками, що займають час, — яскраві; акорди поза тактами
 * (без тривалості), `!` і хвіст після нього — бліді. Транспоновані капо — тим
 * самим правилом, своїм кольором.
 */
import { timedSpans } from "../model/bars";

const INK = { bright: "#3b82f6", pale: "rgb(59 130 246 / 0.5)" };
const TRANSPOSED_INK = { bright: "#6366f1", pale: "rgb(99 102 241 / 0.5)" };

export const chordInk = (timed: boolean, transposed = false) => (transposed ? TRANSPOSED_INK : INK)[timed ? "bright" : "pale"];

/** Блок акорду в смузі: назва, легка заливка й рамка; транспоновані капо — своїм кольором. */
export const chordBlockInk = (transposed: boolean) =>
  transposed
    ? { text: "#4338ca", fill: "rgb(99 102 241 / 0.12)", edge: "rgb(67 56 202 / 0.45)" }
    : { text: "#1e40af", fill: "rgb(59 130 246 / 0.12)", edge: "rgb(30 64 175 / 0.4)" };

/** Рядок акордів шматками поспіль: `[від, до)` і чи займає шматок час. */
export function chordRuns(text: string): { from: number; to: number; timed: boolean }[] {
  const out: { from: number; to: number; timed: boolean }[] = [];
  let at = 0;
  // Сусідні такти ділять риску: кожен проміжок — від того, де скінчився попередній.
  for (const [a, to] of timedSpans(text)) {
    const from = Math.max(a, at);
    if (to <= from) continue;
    if (from > at) out.push({ from: at, to: from, timed: false });
    const last = out[out.length - 1];
    if (last?.timed && last.to === from) last.to = to;
    else out.push({ from, to, timed: true });
    at = to;
  }
  if (at < text.length) out.push({ from: at, to: text.length, timed: false });
  return out;
}
