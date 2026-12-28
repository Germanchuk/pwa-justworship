/** Такти редактора вокалу: що в кожному звучить і співається — з рядків пісні в такти (`VocalBar` їх малює). */
import { barNumber, layout, lineKind, rowBefore, songBars, type BarPart, type Song, type VocalStep } from "../../model";

/** Склад (чи його частина) в такті: `from`–`to` — від початку такту; `past` — скільки з усіх `whole` тіків складу минуло до цієї частини; `ends` — тут він і закінчується. */
export type BarSyllable = Omit<VocalStep, "ln" | "len"> & { past: number; whole: number; ends: boolean; picked: boolean };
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
};
export type VocalBarData = { view: BarView; parts: readonly BarPart[] };

/** Такти пісні підряд; `lines` — кроки за рядками (`vocalLines`), `picked` — ключ вибраного. */
export function vocalBars(song: Song, lines: readonly (readonly VocalStep[])[], timeSignature: string, picked: string | null): VocalBarData[] {
  const times = songBars(song, timeSignature);
  // Рядок тягнуть раніше за його початок — він уже в тактах попереднього (`SONG-197`).
  const early = lines.findIndex((l) => l[0]?.from < 0);
  const before = early < 0 ? -1 : rowBefore(song, early);
  const inRow = (ln: number): readonly VocalStep[] => {
    if (ln !== before) return lines[ln] ?? [];
    const { ticks } = times[ln];
    return [...lines[ln], ...lines[early].map((s) => ({ ...s, from: s.from + ticks, to: s.to + ticks })).filter((s) => s.from < ticks)];
  };
  const out: VocalBarData[] = [];
  let section: string | null = null;
  let start = 0;
  layout(song).forEach((line, ln) => {
    if (lineKind(line) === "note") section = line.words.replace(/^\/\s*/, "");
    for (const { bar, at } of times[ln].parts) {
      if (bar.parts[0].ln !== ln || bar.parts[0].at !== at) continue; // продовження такту з попереднього рядка
      const { parts } = bar;
      out.push({
        parts,
        view: {
          parts: parts.map(({ ln, at, from, to }) => ({ ln, at, from, to })),
          ticks: bar.ticks,
          label: barNumber(start + at, timeSignature),
          section,
          chords: parts.flatMap((p) => inPart(p, times[p.ln].blocks).flatMap(({ tail, name, from }) => (tail ? [] : [{ name, from }]))),
          syllables: parts.flatMap((p) =>
            inPart(p, inRow(p.ln)).map(({ key, text, extra, midi, from, to, past, whole, ends }) => ({ key, text, extra, midi, from, to, past, whole, ends, picked: key === picked })),
          ),
        },
      });
      section = null;
    }
    start += times[ln].ticks;
  });
  return out;
}

/** Такт, у якому тік `at` від початку пісні, і тік у цьому такті; пісня вже скінчилась — `null`. */
export function barAtTick(bars: readonly VocalBarData[], at: number): { i: number; time: number } | null {
  let time = at;
  for (let i = 0; i < bars.length; i++) {
    const { ticks } = bars[i].view;
    if (time < ticks) return { i, time };
    time -= ticks;
  }
  return null;
}

/**
 * Доля, найближча до тіку `time` такту `i`, — тік від початку пісні (`PLAY-72`).
 * Долі — від риски такту, як лінії сітки (`gridOf`); риска наступного такту —
 * теж доля, а за останньою рискою пісні грати вже нічого.
 */
export function nearBeat(bars: readonly VocalBarData[], i: number, time: number, beat: number): number {
  const { ticks } = bars[i].view;
  const start = bars.slice(0, i).reduce((sum, b) => sum + b.view.ticks, 0);
  const near = Math.round(time / beat) * beat;
  if (near < ticks) return start + near;
  return i + 1 < bars.length ? start + ticks : start + (Math.ceil(ticks / beat) - 1) * beat;
}

/** Що з рядка (`from`–`to` — його тіки) припадає на частину такту — у тіках такту. */
const inPart = <T extends { from: number; to: number }>({ at, from, to }: BarPart, items: readonly T[]) =>
  items
    .map((s) => ({ ...s, from: Math.max(s.from - at, 0) + from, to: Math.min(s.to - at, to - from) + from, past: Math.max(at - s.from, 0), whole: s.to - s.from, ends: s.to - at <= to - from }))
    .filter((s) => s.from < s.to);
