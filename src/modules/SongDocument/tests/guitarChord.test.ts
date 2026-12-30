/** Акорд на грифі: рука, якою його беруть (`SONG-211`). */
import { describe, expect, it } from "vitest";
import { chordPitches } from "../playback/chordPitches";
import { guitarChord, OPEN_STRINGS } from "../playback/guitarChord";

/** Як пишуть аплікатури: від товстої струни до тонкої. */
const shape = (name: string) =>
  [...guitarChord(name)!.frets]
    .reverse()
    .map((f) => f ?? "x")
    .join("");

describe("гітара: акорд на грифі", () => {
  it.each([
    ["C", "x32010"],
    ["D", "xx0232"],
    ["E", "022100"],
    ["G", "320003"],
    ["A", "x02220"],
    ["Am", "x02210"],
    ["Dm", "xx0231"],
    ["Em", "022000"],
    ["F", "133211"],
    ["Fm", "133111"],
    ["F#", "244322"],
    ["F#m", "244222"],
    ["Gm", "355333"],
    ["B", "x24442"],
    ["H", "x24442"],
    ["Hm", "x24432"],
    ["Bb", "x13331"],
    ["Bbm", "x13321"],
    ["C#m", "x46654"],
    ["Cm", "x35543"],
    ["Ab", "466544"],
    ["G#m", "466444"],
    ["Eb", "x68886"],
    ["G/B", "x20003"],
    ["D/F#", "200232"],
    ["C/E", "032010"],
    ["C/G", "332010"],
    ["F/A", "x03211"],
    ["A/C#", "x42220"],
    ["Bb/D", "xx0331"],
    ["Am/G", "302210"],
    ["D/A", "x00232"],
    ["G/D", "xx0003"],
    ["Am7", "x02010"],
    ["Em7", "020000"],
    ["Dm7", "xx0211"],
    ["G7", "320001"],
    ["A7", "x02020"],
    ["C7", "x32310"],
    ["D7", "xx0212"],
    ["E7", "020100"],
    ["Cmaj7", "x32000"],
    ["Gmaj7", "320002"],
    ["Dmaj7", "xx0222"],
    ["Cadd9", "x32030"],
    ["Dsus4", "xx0233"],
    ["D4", "xx0233"],
    ["Asus2", "x02200"],
    ["Asus4", "x02230"],
    ["Esus4", "022200"],
    ["F5", "133xxx"],
    ["C5", "x355xx"],
  ])("%s — %s", (name, frets) => expect(shape(name)).toBe(frets));

  it("будь-яка тоніка, вид і бас: рука є, вмістилась у чотири пальці й лади, найнижчою звучить бас", () => {
    const roots = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
    const kinds = ["", "m", "7", "m7", "maj7", "sus4", "sus2", "add9", "6", "m7b5", "dim7", "aug", "9", "m9"];
    const names = roots.flatMap((root) => kinds.flatMap((kind) => [`${root}${kind}`, ...roots.map((bass) => `${root}${kind}/${bass}`)]));
    for (const name of names) {
      const { frets, plucks } = guitarChord(name)!;
      const held = frets.filter((f): f is number => !!f);
      const { pcs, bass } = chordPitches(name)!;
      const pitches = frets.flatMap((f, string) => (f === null ? [] : [OPEN_STRINGS[string] + f]));
      expect(Math.max(0, ...held) - Math.min(9, ...held), name).toBeLessThan(4);
      expect(pitches.length, name).toBeGreaterThan(2);
      expect(Math.min(...pitches) % 12, name).toBe(bass);
      // Щипок будь-якої струни — звук акорду, і там, де в ударі вона мовчить.
      plucks.forEach((f, string) => expect([...pcs, bass], name).toContain((OPEN_STRINGS[string] + f) % 12));
    }
  });

  it("щипок струни, що в ударі мовчить, — найближчий до руки звук акорду", () => {
    expect(guitarChord("D")!.plucks).toEqual([2, 3, 2, 0, 0, 2]); // A — відкрита, E — F#, як у D/F#
    expect(guitarChord("C")!.plucks).toEqual([0, 1, 0, 2, 3, 0]);
    expect(guitarChord("Bm")!.plucks[5]).toBe(2);
  });

  it("не акорд — руки немає", () => {
    expect(guitarChord("Приспів")).toBeNull();
    expect(guitarChord("")).toBeNull();
  });
});
