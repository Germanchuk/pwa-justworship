/**
 * Колір акордів (`SONG-132`, Вова 2026-12-25), однаковий в обох редакторах і
 * режимах: акцентний — акорди, що займають час, разом зі своїми рисками;
 * напівакцентний — решта: рядок без `|`, відкритий край, `!` і хвіст після
 * нього. Обидва сині й добре читаються — різниця в насиченості, а не в
 * прозорості. Транспоновані капо — тим самим правилом, своєю парою.
 */
const INK = { timed: "#2563eb", untimed: "#5b7299" };
const TRANSPOSED_INK = { timed: "#4f46e5", untimed: "#6f6a9c" };

export const chordInk = (timed: boolean, transposed = false) => (transposed ? TRANSPOSED_INK : INK)[timed ? "timed" : "untimed"];

/** Блок акорду в смузі: назва, легка заливка й рамка; транспоновані капо — своїм кольором. */
export const chordBlockInk = (transposed: boolean) => ({
  text: chordInk(true, transposed),
  ...(transposed ? { fill: "rgb(99 102 241 / 0.12)", edge: "rgb(67 56 202 / 0.45)" } : { fill: "rgb(59 130 246 / 0.12)", edge: "rgb(30 64 175 / 0.4)" }),
});

/** Проміжки `[від, до)` за порядком і без перекриття: сусідні такти ділять риску. */
export function mergeSpans(spans: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}
