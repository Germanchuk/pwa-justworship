/**
 * Правка слів і акордів зі смуги (`SONG-130`): рядок тексту замінюється
 * цілком, але пишеться лише різниця — позначки приміток поза зміненим
 * місцем лишаються на своїх словах.
 */
import { describe, expect, it } from "vitest";
import { change } from "./harness";
import { addNote, ALL, replaceIn, resolveNotes, Song } from "../model";
import { setup, texts } from "./testKit";

const SONG = [{ words: "Ти святий, Господь", chords: "Am F       C   G" }];

const marked = (song: Song) => resolveNotes(song, [], () => true).map((n) => `${n.lane}@${n.at?.from}-${n.at?.to}`);

describe("заміна тексту рядка (SONG-130)", () => {
  it("слова: позначка на незміненому слові лишається на ньому", () => {
    const { net } = setup(SONG);
    // «Господь» — 11..18
    change(net.A, () => addNote(net.A, 0, "words", 11, 18, { id: "n", author: "Оля", visibleFor: [ALL], color: "#F5C518", body: "" }));
    change(net.A, () => replaceIn(net.A, 1, "Ти Святий наш, Господь"));
    expect(texts(net.B)).toEqual(["c:Am F       C   G", "w:Ти Святий наш, Господь"]);
    expect(marked(net.B)).toEqual(["words@15-22"]);
  });

  it("акорди: замінено один акорд, решта на місці", () => {
    const { net } = setup(SONG);
    change(net.A, () => replaceIn(net.A, 0, "Am Dm      C   G"));
    expect(texts(net.B)).toEqual(["c:Am Dm      C   G", "w:Ти святий, Господь"]);
  });

  it("стерти все й записати порожнє — рядок лишається", () => {
    const { net } = setup(SONG);
    change(net.A, () => replaceIn(net.A, 1, ""));
    expect(texts(net.B)).toEqual(["c:Am F       C   G", "e:"]);
  });
});
