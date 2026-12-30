import { Midi } from "@tonaljs/tonal";
import { describe, expect, it } from "vitest";
import { chordPitches } from "./chordPitches";
import { voiceChord, type Hands } from "./voiceChord";

const names = (notes: number[]) => notes.map((n) => Midi.midiToNoteName(n, { sharps: true })).join(" ");
/** Руки для послідовності акордів, як їх зіграють підряд. */
const play = (chords: string): Hands[] => {
  let hands: Hands | null = null;
  return chords.split(" ").map((name) => (hands = voiceChord(chordPitches(name)!, hands)));
};
const shown = (chords: string) => play(chords).map(({ left, right }) => `${names(left)} | ${names(right)}`);

describe("voiceChord — акорд двома руками", () => {
  it("ліва — бас октавою, права — тісно біля середини; далі — найкоротшим шляхом", () => {
    expect(shown("C G Am F")).toEqual(["C2 C3 | C4 E4 G4", "G2 G3 | B3 D4 G4", "A1 A2 | C4 E4 A4", "F2 F3 | C4 F4 A4"]);
  });

  it("що веде бас, права не повторює: терція слеш-акорду, тоніка септакорду; у нонакорді — ще й квінта", () => {
    expect(shown("D/F#")).toEqual(["F#2 F#3 | A3 D4 A4"]);
    expect(shown("Am7")).toEqual(["A1 A2 | C4 E4 G4"]);
    expect(shown("C9")).toEqual(["C2 C3 | D4 E4 A#4"]);
    expect(shown("Am/G")).toEqual(["G2 G3 | C4 E4 A4"]); // бас поза акордом — права бере його весь
  });

  it("дві ноти правій замало — нижня ще й октавою", () => {
    expect(shown("C5")).toEqual(["C2 C3 | C4 G4 C5"]);
  });

  it("на довгій послідовності права не сповзає з середини, а руки не налазять", () => {
    const hands = play("G D/F# Em C G/B Am7 D G Bb F/A Gm Eb F A B E F#m G#m C# F# B E A D ".repeat(4).trim());
    hands.forEach(({ left, right }, i) => {
      expect(right[0] - left[1]).toBeGreaterThanOrEqual(3);
      expect(right[0]).toBeGreaterThanOrEqual(55);
      expect(right[right.length - 1]).toBeLessThanOrEqual(76);
      if (i) expect(Math.abs(right[right.length - 1] - hands[i - 1].right[hands[i - 1].right.length - 1])).toBeLessThanOrEqual(7);
    });
  });

  it("`D4` — це `Dsus4`", () => {
    expect(shown("D4 D4/F#")).toEqual(shown("Dsus4 Dsus4/F#"));
  });
});
