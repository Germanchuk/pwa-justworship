import { describe, expect, it } from "vitest";
import { syllablesOf, syllableText } from "../model/syllables";

const split = (words: string) => syllablesOf(words).map((s) => syllableText(words, s));

describe("кроки рядка слів (SONG-181)", () => {
  it.each([
    ["Одне понад усе", ["Одне", "понад", "усе"]],
    ["Ти найвеличніший, Господь", ["Ти", "найвеличніший", "Господь"]],
    ["Імʼя", ["Імʼя"]],
    ["Ім‘я", ["Ім‘я"]],
    ["Його", ["Його"]], // «Й» двома символами
  ])("без знака слово ціле: %s", (words, parts) => expect(split(words)).toEqual(parts));

  it.each([
    ["Не·бе·са", ["Не", "бе", "са"]],
    ["Не•бе•са", ["Не", "бе", "са"]],
    ["Не·беса", ["Не", "беса"]],
    ["про·слав, Ім·ʼя", ["про", "слав", "Ім", "ʼя"]],
    ["Ім___ʼя", ["Ім", "ʼя"]],
    ["сер__·ця", ["сер", "ця"]],
  ])("ділить лише знак і `___`: %s", (words, parts) => expect(split(words)).toEqual(parts));

  it("слово без голосної — з наступним, у кінці — з попереднім; поділене знаком — як поділили", () => {
    expect(split("з тем·ряви")).toEqual(["з тем", "ряви"]);
    expect(split("прийшов в")).toEqual(["прийшов в"]);
    expect(split("в· Тобі")).toEqual(["в", "Тобі"]);
  });

  it("записи з цифрами не співаються", () => {
    expect(split("Слава (2р.)")).toEqual(["Слава"]);
    expect(split("x2")).toEqual([]);
  });

  it("кроки не налазять і йдуть за порядком", () => {
    const s = syllablesOf("Ти най·ве·личніший, в То·бі ___ життя");
    s.reduce((end, x) => {
      expect(x.from).toBeGreaterThanOrEqual(end);
      expect(x.letter).toBeGreaterThanOrEqual(x.from);
      expect(x.letter).toBeLessThan(x.to);
      return x.to;
    }, 0);
  });
});
