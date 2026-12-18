/**
 * Довжина рядка з тактів акордів (`SONG-131`) і що в рядку яскраве
 * (`SONG-132`): такт — лише між двома рисками; акорди поза тактами тривалості
 * не мають; рядок без тактів — нульової довжини.
 */
import { describe, expect, it } from "vitest";
import { chordBlocks, chordPulses, layout, lineLength, replaceIn, timedSpans } from "../model";
import { chordRuns } from "../editor/chordInk";
import { change, makePair } from "./harness";

const lengthOf = (chords: string, ts = "4/4") => {
  const { A } = makePair([{ chords, words: "Ти святий" }]);
  return lineLength(layout(A)[0].line, ts);
};

describe("довжина рядка — його такти", () => {
  it("такт триває розмір; рядок — суму своїх тактів", () => {
    expect(chordPulses("| C | G |", "4/4")).toBe(8);
    expect(chordPulses("| C G |", "4/4")).toBe(4);
    expect(chordPulses("| C . . . | F |", "4/4")).toBe(8);
    expect(lengthOf("| C | G |")).toBe(16); // у вісімках
  });

  it("розмір: долі — одиниці знаменника", () => {
    expect(chordPulses("| C | G |", "3/4")).toBe(6);
    expect(lengthOf("| C | G |", "3/4")).toBe(12);
    expect(chordPulses("| C |", "6/8")).toBe(6);
    expect(lengthOf("| C |", "6/8")).toBe(6);
  });

  it("частина рядка розмічена — рахуються лише такти між рисками", () => {
    expect(chordPulses("| C | G Am", "4/4")).toBe(4);
    expect(chordPulses("Em | C | G", "4/4")).toBe(4);
    expect(lengthOf("| C . . . | G Am")).toBe(8);
  });

  it("без рисок — нуль: акорди без тривалості", () => {
    expect(chordPulses("C  G  Am", "4/4")).toBe(0);
    expect(lengthOf("C  G  Am")).toBe(0);
    expect(lengthOf("| C")).toBe(0); // риска з одного боку — такту немає
    const { A } = makePair([{ words: "Лише слова" }]);
    expect(lineLength(layout(A)[0].line, "4/4")).toBe(0);
  });

  it("`!` вкорочує такт; тиша `_` займає час; такт, де нічого не звучить, — ні (`SONG-33`, `SONG-34`, `SONG-45`)", () => {
    expect(chordPulses("| C . . ! |", "4/4")).toBe(3);
    expect(lengthOf("| C . . ! |")).toBe(6);
    expect(chordPulses("| C | _ |", "4/4")).toBe(8);
    expect(chordPulses("| C | | G |", "4/4")).toBe(8);
    expect(chordPulses("| ! . . . |", "4/4")).toBe(0);
  });

  it("довжина йде за текстом: дописали такт — рядок довшав", () => {
    const { A } = makePair([{ chords: "| C |", words: "Ти святий" }]);
    expect(lineLength(layout(A)[0].line, "4/4")).toBe(8);
    change(A, () => replaceIn(A, layout(A)[0].first, "| C | G |"));
    expect(layout(A)[0].chords).toBe("| C | G |");
    expect(lineLength(layout(A)[0].line, "4/4")).toBe(16);
  });
});

describe("яскраве й бліде (`SONG-132`)", () => {
  it("такти, що займають час, — від риски до риски; сусідні ділять риску", () => {
    expect(timedSpans("| C | G Am")).toEqual([[0, 5]]);
    expect(timedSpans("| C | G |")).toEqual([
      [0, 5],
      [4, 9],
    ]);
    expect(chordRuns("| C | G |")).toEqual([{ from: 0, to: 9, timed: true }]);
  });

  it("акорди поза тактами — бліді, з обох боків", () => {
    expect(chordRuns("Em | C | G")).toEqual([
      { from: 0, to: 3, timed: false },
      { from: 3, to: 8, timed: true },
      { from: 8, to: 10, timed: false },
    ]);
    expect(chordRuns("C  G")).toEqual([{ from: 0, to: 4, timed: false }]);
    expect(chordRuns("")).toEqual([]);
  });

  it("`!` і хвіст після нього — бліді (`SONG-46`)", () => {
    expect(chordRuns("| C . ! . |")).toEqual([
      { from: 0, to: 5, timed: true },
      { from: 5, to: 11, timed: false },
    ]);
  });
});

describe("акорди блоками в смузі", () => {
  const spans = (chords: string, ts = "4/4") => chordBlocks(chords, ts).map((b) => [b.name, b.from, b.to]);

  it("акорд тягнуть його крапки; кожен такт — свої блоки", () => {
    expect(spans("| G . . D/F# |")).toEqual([
      ["G", 0, 3],
      ["D/F#", 3, 4],
    ]);
    expect(spans("| C | C . . . |")).toEqual([
      ["C", 0, 4],
      ["C", 4, 8],
    ]);
    expect(spans("| C . . . . . . Em |")).toEqual([
      ["C", 0, 3.5],
      ["Em", 3.5, 4],
    ]);
  });

  it("тиша й крапки на початку такту блоку не дають", () => {
    expect(spans("| . . . D/F# |")).toEqual([["D/F#", 3, 4]]);
    expect(spans("| C . _ . | G |")).toEqual([
      ["C", 0, 2],
      ["G", 4, 8],
    ]);
  });

  it("лише такти, що займають час: поза рисками й після `!` — нічого", () => {
    expect(spans("Am | C | G")).toEqual([["C", 0, 4]]);
    expect(spans("| F . ! . | G |")).toEqual([
      ["F", 0, 2],
      ["G", 2, 6],
    ]);
    expect(spans("| | C G")).toEqual([]);
  });

  it("межі в тексті — акорд разом зі своїми крапками", () => {
    expect(chordBlocks("| G . . D |", "4/4").map((b) => [b.charFrom, b.charTo])).toEqual([
      [2, 7],
      [8, 9],
    ]);
  });
});
