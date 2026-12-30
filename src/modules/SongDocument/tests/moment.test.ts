/** Акорд, на якому людина зараз у редакторі кахона, і його склади в Аркуші (`SONG-205`); програвач кахона (`PLAY-74`). */
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addLane, chordOver, layout, linesOf, type LineInit, type Song } from "../model";
import { staffPlan } from "../playback/timeline";
import { change, makePair } from "./harness";

/** Те, що підсвітить Аркуш: рядок — акорд — слова. */
const lit = (song: Song, ln: number, tick: number) =>
  chordOver(song, ln, tick).map((s) => [s.ln, s.chords ? layout(song)[s.ln].chords.slice(...s.chords) : null, s.words ? layout(song)[s.ln].words.slice(...s.words) : null]);
const song = (...lines: LineInit[]) => makePair(lines).A;

describe("акорд і склади під ним (SONG-205)", () => {
  it("склади — ті, що стоять під акордом в Аркуші", () => {
    const s = song({ chords: "| Am  . F  . |", words: "  Ти святий Господь" });
    expect(lit(s, 0, 0)).toEqual([[0, "Am  .", "Ти свя"]]);
    expect(lit(s, 0, 191)).toEqual([[0, "Am  .", "Ти свя"]]);
    expect(lit(s, 0, 192)).toEqual([[0, "F  .", "тий Господь"]]);
  });

  it("акорд без складів; де акорду немає — сама тиша", () => {
    const s = song({ chords: "| Am | _ | G |", words: "" }, { chords: "|...F/A| Bb |", words: "Ти       мій" });
    expect(lit(s, 0, 0)).toEqual([[0, "Am", null]]);
    expect(lit(s, 0, 384)).toEqual([[0, "_", null]]);
    expect(lit(s, 0, 768)).toEqual([[0, "G", null]]);
    expect(lit(s, 1, 100)).toEqual([[1, "...", "Ти"]]);
    expect(lit(s, 1, 288)).toEqual([[1, "F/A", null]]);
    expect(lit(s, 1, 384)).toEqual([[1, "Bb", "мій"]]);
  });

  it("такт крізь кінець рядка: акорд — в обох рядках, з якого б не дивились", () => {
    const s = song({ chords: "| C .", words: "Ти" }, { words: "" }, { chords: ". . | G |", words: "Ми    йдемо" });
    const both = [[0, "C .", "Ти"], [2, ". .", "Ми"]];
    expect(lit(s, 0, 100)).toEqual(both);
    expect(lit(s, 2, 100)).toEqual(both);
    expect(lit(s, 2, 192)).toEqual([[2, "G", "йдемо"]]);
  });

  it("затакт — під останнім акордом рядка вище (SONG-200)", () => {
    const s = song({ chords: "|G                |G", words: "Погляд здійми, бо наш Цар" }, { chords: "             |Em |", words: "Світло для світу" });
    expect(lit(s, 0, 384).map((l) => l[0])).toEqual([0, 1]);
    expect(lit(s, 0, 384)[1]).toEqual([1, null, "Світло для сві"]);
    expect(lit(s, 1, 0)).toEqual([[1, "Em", "ту"]]);
  });

  it("акорди набрано довільно — за стовпчиками", () => {
    const s = song({ chords: "Am | C . F . |", words: "Ти  святий Господь" });
    expect(lit(s, 0, 0)).toEqual([[0, "C .", "тий"]]);
    expect(lit(s, 0, 192)).toEqual([[0, "F .", "Господь"]]);
  });
});

it("кахон звучить з акордами й долями; інші доріжки — ні (PLAY-74)", () => {
  const { A: s } = makePair([{ chords: "| C . |", words: "Ти" }, { words: "без тактів" }]);
  let [own, other] = ["", ""];
  change(s, () => {
    [own, other] = [addLane(s, "cajon", linesOf(s)), addLane(s, "cajon", linesOf(s))];
    const cells = (id: string) => (linesOf(s)[0].get(id) as Y.Map<unknown>).get("cells") as Y.Map<string>;
    cells(own).set("1.193/1", "o");
    cells(other).set("1.1/2", "o");
  });
  const plan = staffPlan(s, own, 0)!;
  expect(plan.hits.map((h) => [h.tick, h.kind === "chord" ? h.name : h.kind === "cajon" && h.hit])).toEqual([[0, "C"], [192, "B"]]);
  expect(plan.beats).toEqual([0, 96, 192, 288]);
  expect(staffPlan(s, own, 1)).toBeNull();
});

it("таби звучать з акордами й долями, як кахон (SONG-150)", () => {
  const { A: s } = makePair([{ chords: "| C . |", words: "Ти" }]);
  let own = "";
  change(s, () => {
    own = addLane(s, "tab", linesOf(s));
    addLane(s, "cajon", linesOf(s));
    ((linesOf(s)[0].get(own) as Y.Map<unknown>).get("cells") as Y.Map<string>).set("1.193/2", "5");
  });
  const plan = staffPlan(s, own, 0)!;
  expect(plan.hits.map((h) => [h.tick, h.kind === "chord" ? h.name : h.kind === "tab" && h.fret])).toEqual([[0, "C"], [192, 5]]);
  expect(plan.beats).toEqual([0, 96, 192, 288]);
});
