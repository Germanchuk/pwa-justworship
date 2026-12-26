/** Такти редактора вокалу: що в кожному звучить і співається — з рядків пісні в такти (`VocalBar` їх малює). */
import { barNumber, layout, lineKind, songBars, type BarPart, type Song, type VocalStep } from "../../model";

/** Склад (чи його частина) в такті: `from`–`to` — від початку такту; `starts`, `ends` — тут він починається й закінчується, а не в сусідньому. */
export type BarSyllable = Omit<VocalStep, "ln" | "len"> & { starts: boolean; ends: boolean; picked: boolean };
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
            inPart(p, lines[p.ln] ?? []).map(({ key, text, extra, midi, from, to, starts, ends }) => ({ key, text, extra, midi, from, to, starts, ends, picked: key === picked })),
          ),
        },
      });
      section = null;
    }
    start += times[ln].ticks;
  });
  return out;
}

/** Що з рядка (`from`–`to` — його тіки) припадає на частину такту — у тіках такту. */
const inPart = <T extends { from: number; to: number }>({ at, from, to }: BarPart, items: readonly T[]) =>
  items
    .map((s) => ({ ...s, from: Math.max(s.from - at, 0) + from, to: Math.min(s.to - at, to - from) + from, starts: s.from >= at, ends: s.to - at <= to - from }))
    .filter((s) => s.from < s.to);
