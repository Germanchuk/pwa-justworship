/**
 * Побудувати голос з мелодії (`SONG-213`, ADR-0048): пісня → ноти для
 * `harmonize` → записи доріжки вокалу.
 *
 * Побудований голос — звичайна доріжка: ноти правлять руками, час складів
 * спільний з мелодією (`SONG-186`). Склад, якого торкалась людина, перебудова не
 * чіпає, а решту веде навколо нього.
 */
import {
  isByHand,
  layout,
  lineKind,
  lineStarts,
  readMeta,
  songBars,
  songLanes,
  staffBeatTicks,
  syllableOf,
  tonicNote,
  vocalLines,
  vocalStepsOf,
  writeBuilt,
  type BuiltSyllable,
  type LaneDef,
  type Song,
  type VocalStep,
  type VocalSteps,
} from "../model";
import { chordPitches, soundName } from "../playback/chordPitches";
import { fits, harmonize, scaleOf, type LeadNote, type Range } from "./harmonize";

/** Голос на вибір; `octave` — та сама мелодія октавою вище чи нижче. */
export type VoicePart = Range & { id: string; name: string; octave?: true };

/** Діапазони зручні, не крайні: альт G3–C5, тенор C3–G4, баритон G2–D4. */
export const VOICE_PARTS: readonly VoicePart[] = [
  { id: "womanHigh", name: "Жіночий, вищий", side: 1, lo: 55, hi: 72 },
  { id: "manHigh", name: "Чоловічий, вищий", side: 1, lo: 48, hi: 67 },
  { id: "womanLow", name: "Жіночий, нижчий", side: -1, lo: 55, hi: 69 },
  { id: "manLow", name: "Чоловічий, нижчий", side: -1, lo: 43, hi: 62 },
  { id: "octaveUp", name: "Октавою вище", side: 1, lo: 57, hi: 76, octave: true },
  { id: "octaveDown", name: "Октавою нижче", side: -1, lo: 40, hi: 64, octave: true },
];

/** Пауза, після якої починається нова фраза, — 1/8. */
const BREATH = 48;

const notesOf = (song: Song, id: string) => vocalLines(vocalStepsOf(song.doc, id)!).flat();
const hasNotes = (song: Song, id: string, own = false) => notesOf(song, id).some((s) => s.midi !== null && !(own && s.built));

/** Голоси, за якими можна будувати доріжку `id`: перший — той, що записала людина. */
export function melodiesFor(song: Song, id: string): LaneDef[] {
  const lanes = songLanes(song.doc).filter((l) => l.kind === "vocal" && l.id !== id && hasNotes(song, l.id));
  return [...lanes.filter((l) => hasNotes(song, l.id, true)), ...lanes.filter((l) => !hasNotes(song, l.id, true))];
}

/** Частина пісні, у якій є мелодія: `ln` — рядок, з якого вона починається. */
export type SungSection = { ln: number; name: string; lines: number[] };

export function sungSections(song: Song, melody: string): SungSection[] {
  const out: SungSection[] = [{ ln: 0, name: "Початок", lines: [] }];
  const lines = vocalLines(vocalStepsOf(song.doc, melody)!);
  layout(song).forEach((line, ln) => {
    if (lineKind(line) === "note") out.push({ ln, name: line.words.replace(/^\/\s*|[:\s]+$/g, ""), lines: [] });
    else if (lines[ln]?.some((s) => s.midi !== null)) out[out.length - 1].lines.push(ln);
  });
  return out.filter((s) => s.lines.length > 0);
}

/** Де голос уже співає побудоване: перебудовуючи, пропонуємо ті самі частини. Ще ніде — приспіви й бриджі, а немає таких — усе. */
export function usualSections(song: Song, id: string, sections: readonly SungSection[]): SungSection[] {
  const lines = vocalLines(vocalStepsOf(song.doc, id)!);
  const built = sections.filter((s) => s.lines.some((ln) => lines[ln].some((step) => step.built && step.midi !== null)));
  if (built.length) return built;
  const full = sections.filter((s) => /приспів|припев|бридж|міст|chorus|bridge|tag|тег/i.test(s.name));
  return full.length ? full : [...sections];
}

/** Нота задачі: що до неї шукати й куди писати. */
type Asked = LeadNote & { key: string; /** Від початку складу, тіки. */ at: number };
export type VoiceTask = { notes: Asked[]; scale: ReadonlySet<number>; /** Склади, які голос пише: з нотою чи мовчки. */ syllables: string[] };

/** Що заспівати голосові `id` до мелодії `melody` у рядках `lines`. */
export function voiceTask(song: Song, id: string, melody: string, lines: ReadonlySet<number>): VoiceTask {
  const { timeSignature, key } = readMeta(song.doc);
  const starts = lineStarts(song);
  const rows = songBars(song, timeSignature);
  const timed = (steps: readonly VocalStep[]) => steps.map((s) => ({ ...s, from: starts[s.ln] + s.from, to: starts[s.ln] + s.to }));
  const chords = rows.flatMap(({ blocks }, ln) =>
    blocks.flatMap((b) => {
      const tones = chordPitches(soundName(b.name));
      return tones ? [{ pcs: tones.pcs, from: starts[ln] + b.from, to: starts[ln] + b.to }] : [];
    }),
  );
  const barStarts = rows.flatMap(({ parts }, ln) => parts.map((p) => starts[ln] + p.at - p.from));
  const beat = staffBeatTicks(timeSignature);
  const onBeat = (tick: number) => (tick - (barStarts.filter((b) => b <= tick).pop() ?? 0)) % beat === 0;
  const singing = (steps: readonly VocalStep[]) => timed(steps).filter((s) => s.midi !== null);
  const others = songLanes(song.doc)
    .filter((l) => l.kind === "vocal" && l.id !== id && l.id !== melody)
    .flatMap((l) => singing(notesOf(song, l.id)));
  const ask = (s: VocalStep, midi: number, start: number, fixed: number | null): Asked => ({
    key: s.key,
    at: s.from - start,
    midi,
    from: s.from,
    to: s.to,
    strong: onBeat(s.from),
    breath: false,
    chords: chords.filter((c) => c.from < s.to && c.to > s.from).map((c) => ({ pcs: c.pcs, from: Math.max(c.from, s.from), to: Math.min(c.to, s.to) })),
    others: others.filter((o) => o.from <= s.from && o.to > s.from).map((o) => o.midi!),
    fixed,
  });

  const bySyllable = (steps: readonly VocalStep[]) => {
    const out = new Map<string, VocalStep[]>();
    timed(steps).forEach((s) => out.set(syllableOf(s.key), [...(out.get(syllableOf(s.key)) ?? []), s]));
    return out;
  };
  const lead = bySyllable(notesOf(song, melody));
  const whole = [...lead.values()].flat().flatMap((s) => (s.midi === null ? [] : [ask(s, s.midi, s.from, null)]));
  const syllables: string[] = [];
  const notes: Asked[] = [];
  bySyllable(notesOf(song, id)).forEach((own, syllable) => {
    const start = own[0].from;
    const melodyHere = lead.get(syllable) ?? [];
    if (isByHand(own)) {
      // Нота людини стоїть, а мелодія під нею — та, що звучить у цю мить.
      own.forEach((s) => {
        const under = melodyHere.filter((m) => m.from <= s.from).pop()?.midi ?? null;
        if (s.midi !== null && under !== null) notes.push(ask(s, under, start, s.midi));
      });
      return;
    }
    syllables.push(syllable);
    if (lines.has(own[0].ln)) melodyHere.forEach((s) => s.midi !== null && notes.push(ask(s, s.midi, start, null)));
  });
  notes.sort((a, b) => a.from - b.from);
  notes.forEach((n, i) => (n.breath = !i || n.from - notes[i - 1].to >= BREATH));
  return { notes, syllables, scale: scaleOf(whole, tonicNote(key) % 12) };
}

/** Партія `part` для задачі: ноти по порядку (`null` — тут нічого не заспівати) і чи вона цьому голосові зручна. */
export function singPart({ notes, scale }: VoiceTask, part: VoicePart): { sung: (number | null)[]; fits: boolean } {
  const sung = part.octave ? notes.map((n) => n.fixed ?? n.midi + 12 * part.side) : harmonize(notes, scale, part);
  return { sung, fits: notes.length > 0 && fits(notes, sung, part) };
}

/** Записати побудоване в доріжку. Розспів, на якому голос стоїть, — одна нота. Викликати в транзакції. */
export function writeVoice(steps: VocalSteps, { notes, syllables }: VoiceTask, sung: readonly (number | null)[]) {
  const own = new Map<string, BuiltSyllable["notes"][number][]>(syllables.map((key) => [key, []]));
  notes.forEach(({ key, at, fixed }, i) => {
    const [list, midi] = [own.get(syllableOf(key)), sung[i]];
    if (list && fixed === null && midi !== null && list[list.length - 1]?.midi !== midi) list.push({ key, at, midi });
  });
  writeBuilt(steps, [...own].map(([key, list]) => ({ key, notes: list })));
}
