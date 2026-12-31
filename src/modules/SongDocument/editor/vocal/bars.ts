/** Такти редактора вокалу: що в кожному звучить і співається — з рядків пісні в такти (`VocalBar` їх малює). */
import { barNumber, layout, lineKind, lineStarts, MIN_STEP, partsOf, songBars, type BarPart, type LineBars, type Song, type VocalStep } from "../../model";
import { nearBeat } from "../staff/bars";

/** Склад (чи його частина) в такті: `from`–`to` — від початку такту; `past` — скільки з усіх `whole` тіків складу минуло до цієї частини; `ends` — тут він і закінчується. */
export type BarSyllable = Omit<VocalStep, "ln" | "len" | "built"> & { past: number; whole: number; ends: boolean; picked: boolean };
/**
 * Ключ частини складу в її такті. Самого складу замало: коли такт спільний для
 * двох рядків, а перший склад тягнуть за початок свого, у такті обидві його
 * частини, — і з однаковими ключами React лишав у такті зайві підсвітки.
 */
export const pieceKey = ({ key, past }: BarSyllable) => (past ? `${key}+` : key);
export type BarView = {
  parts: Omit<BarPart, "bar">[];
  ticks: number;
  /** Номер такту в пісні. */
  label: string;
  /** Назва частини пісні, що починається з цього такту. */
  section: string | null;
  chords: { name: string; from: number }[];
  syllables: BarSyllable[];
  /** Ноти інших голосів пісні — блідо, під складами (`SONG-214`). */
  others: { from: number; to: number; midi: number }[];
  /** Що з такту виділено (`SONG-215`). */
  zone: { from: number; to: number } | null;
};
/** `part` — котра частина пісні (`partsOf`) починається з цього такту; складів у ній немає — `null`: виділяти нічого. */
export type VocalBarData = { view: BarView; parts: readonly BarPart[]; part: number | null };

/** Кроки за рядками (`vocalLines`) — по рядках, де вони звучать: доки складу не записали, він буває й поза своїм (`SONG-197`, `SONG-203`). */
function whereSung(times: readonly LineBars[], starts: readonly number[], lines: readonly (readonly VocalStep[])[]): VocalStep[][] {
  const sung: VocalStep[][] = times.map(() => []);
  lines.forEach((line, ln) =>
    line.forEach((s) => {
      const [from, to] = [starts[ln] + s.from, starts[ln] + s.to];
      let row = ln;
      while (row > 0 && starts[row] > from) row--;
      for (; row < sung.length && starts[row] < to; row++) {
        if (from < starts[row] + times[row].ticks) sung[row].push(row === ln ? s : { ...s, from: from - starts[row], to: to - starts[row] });
      }
    }),
  );
  return sung;
}

/** Такти пісні підряд; `lines` — кроки за рядками (`vocalLines`), `others` — такі ж інших голосів, `picked` — ключ вибраного, `zone` — виділене, тіки пісні. */
export function vocalBars(
  song: Song,
  lines: readonly (readonly VocalStep[])[],
  timeSignature: string,
  picked: string | null,
  others: readonly (readonly (readonly VocalStep[])[])[] = [],
  zone: { from: number; to: number } | null = null,
): VocalBarData[] {
  const times = songBars(song, timeSignature);
  const starts = lineStarts(song);
  const sung = whereSung(times, starts, lines);
  const behind = others.map((voice) => whereSung(times, starts, voice));
  const pieces = partsOf(song);
  const out: VocalBarData[] = [];
  let section: string | null = null;
  layout(song).forEach((line, ln) => {
    if (lineKind(line) === "note") section = line.words.replace(/^\/\s*/, "");
    for (const { bar, at } of times[ln].parts) {
      if (bar.parts[0].ln !== ln || bar.parts[0].at !== at) continue; // продовження такту з попереднього рядка
      const { parts } = bar;
      const from = starts[ln] + at;
      const marked = zone && { from: Math.max(zone.from - from, 0), to: Math.min(zone.to - from, bar.ticks) };
      out.push({
        parts,
        part: section === null || !lines.some((line, k) => line.length > 0 && pieces[k] === pieces[ln]) ? null : pieces[ln],
        view: {
          parts: parts.map(({ ln, at, from, to }) => ({ ln, at, from, to })),
          ticks: bar.ticks,
          label: barNumber(from, timeSignature),
          section,
          chords: parts.flatMap((p) => inPart(p, times[p.ln].blocks).flatMap(({ tail, name, from }) => (tail ? [] : [{ name, from }]))),
          syllables: parts.flatMap((p) =>
            inPart(p, sung[p.ln]).map(({ key, text, extra, midi, silent, from, to, past, whole, ends }) => ({ key, text, extra, midi, silent, from, to, past, whole, ends, picked: key === picked })),
          ),
          others: behind.flatMap((voice) => parts.flatMap((p) => inPart(p, voice[p.ln]).flatMap(({ from, to, midi }) => (midi === null ? [] : [{ from, to, midi }])))),
          zone: marked && marked.from < marked.to ? marked : null,
        },
      });
      section = null;
    }
  });
  return out;
}

/**
 * Куди стає настуканий склад (`SONG-203`): лінія сітки `grid`, найближча до тіку
 * `time` такту `i`, — тік від початку пісні. Там уже стоїть попередній (`after`)
 * — тапнули швидше, ніж крок сітки: тоді сітка дрібніша, аж до 1/32.
 */
export function tapTick(bars: readonly VocalBarData[], { i, time }: { i: number; time: number }, grid: number, after: number): number {
  for (let step = grid; step > MIN_STEP; step /= 2) {
    const at = nearBeat(bars, i, time, step);
    if (at > after) return at;
  }
  return Math.max(nearBeat(bars, i, time, MIN_STEP), after + MIN_STEP);
}

/** Що з рядка (`from`–`to` — його тіки) припадає на частину такту — у тіках такту. */
const inPart = <T extends { from: number; to: number }>({ at, from, to }: BarPart, items: readonly T[]) =>
  items
    .map((s) => ({ ...s, from: Math.max(s.from - at, 0) + from, to: Math.min(s.to - at, to - from) + from, past: Math.max(at - s.from, 0), whole: s.to - s.from, ends: s.to - at <= to - from }))
    .filter((s) => s.from < s.to);
