/** Звуки акорду за його назвою — без синта: і роялю, і гітарі, і редакторам. */
import { Chord, Midi, Note } from "@tonaljs/tonal";
import type { ChordTones } from "./voiceChord";

const pitchClass = (name: string) => {
  const midi = Midi.toMidi(`${name}4`);
  return midi == null ? null : ((midi % 12) + 12) % 12;
};

/** Акорд для синта: українське `H` — це `B`, дужки не звучать. */
export const soundName = (name: string) => name.replace(/[()]/g, "").replace(/(^|\/)H/g, "$1B");

/** Звуки акорду за назвою (`Am7`, `F/A`); не акорд і не нота — `null`. */
export function chordPitches(name: string): ChordTones | null {
  const [symbol, slash] = name.split("/");
  const parsed = Chord.get(symbol.replace(/^([A-G][#b]?)4$/, "$1sus4")); // `D4` музиканти пишуть замість `Dsus4`
  const pcs = (parsed.notes.length ? parsed.notes : [Note.get(symbol).name].filter(Boolean)).map(pitchClass).filter((pc): pc is number => pc != null);
  if (!pcs.length) return null;
  return { pcs, bass: (slash ? pitchClass(Note.get(slash).name) : null) ?? pcs[0] };
}
