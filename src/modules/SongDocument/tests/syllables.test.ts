import { describe, expect, it } from "vitest";
import { syllablesOf, syllableText } from "../model/syllables";

const split = (words: string) => syllablesOf(words).map((s) => syllableText(words, s));

describe("склади (SONG-181)", () => {
  it.each([
    ["Одне понад усе", ["Од", "не", "по", "над", "у", "се"]],
    ["Небеса", ["Не", "бе", "са"]],
    ["сильний", ["силь", "ний"]],
    ["Господь", ["Гос", "подь"]],
    ["Імʼя", ["Ім", "ʼя"]],
    ["Ім___ʼя", ["Ім", "ʼя"]],
    ["найвеличніший", ["най", "ве", "лич", "ні", "ший"]],
    ["ходжу", ["хо", "джу"]],
  ])("%s", (words, parts) => expect(split(words)).toEqual(parts));

  it("слово без голосної — з наступним складом, у кінці — з попереднім", () => {
    expect(split("з темряви")).toEqual(["з тем", "ря", "ви"]);
    expect(split("прийшов в")).toEqual(["прий", "шов в"]);
  });

  it("`___` між голосними — межа автора", () => {
    expect(split("сер___ця")).toEqual(["сер", "ця"]);
    expect(split("се___рця")).toEqual(["се", "рця"]);
  });

  it("записи з цифрами не співаються", () => {
    expect(split("Слава (2р.)")).toEqual(["Сла", "ва"]);
    expect(split("x2")).toEqual([]);
  });

  it("склади не налазять і йдуть за порядком", () => {
    const s = syllablesOf("Ти найвеличніший, в Тобі ___ життя");
    s.reduce((end, x) => {
      expect(x.from).toBeGreaterThanOrEqual(end);
      expect(x.vowel).toBeGreaterThanOrEqual(x.from);
      expect(x.vowel).toBeLessThan(x.to);
      return x.to;
    }, 0);
  });
});
