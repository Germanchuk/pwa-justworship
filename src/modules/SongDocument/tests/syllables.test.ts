import { describe, expect, it } from "vitest";
import { bordersOf, syllablesOf, syllableText } from "../model/syllables";

const split = (words: string) => syllablesOf(words).map((s) => syllableText(words, s));
/** Рядок після «Поділити на склади». */
const divided = (words: string) => bordersOf(words).reduceRight((text, at) => `${text.slice(0, at)}_${text.slice(at)}`, words);

describe("кроки рядка слів (SONG-181)", () => {
  it.each([
    ["Одне понад усе", ["Одне", "понад", "усе"]],
    ["Ти найвеличніший, Господь", ["Ти", "найвеличніший", "Господь"]],
    ["Імʼя", ["Імʼя"]],
    ["Ім‘я", ["Ім‘я"]],
    ["Його", ["Його"]], // «Й» двома символами
  ])("без `_` слово ціле: %s", (words, parts) => expect(split(words)).toEqual(parts));

  it.each([
    ["Не_бе_са", ["Не", "бе", "са"]],
    ["Не_беса", ["Не", "беса"]],
    ["про_слав, Ім_ʼя", ["про", "слав", "Ім", "ʼя"]],
    ["Ім___ʼя", ["Ім", "ʼя"]],
    ["душа___ моя", ["душа", "моя"]],
  ])("ділить лише `_`, один чи кілька: %s", (words, parts) => expect(split(words)).toEqual(parts));

  it("слово без голосної — з наступним, у кінці — з попереднім; з `_` — саме собою", () => {
    expect(split("з тем_ряви")).toEqual(["з тем", "ряви"]);
    expect(split("прийшов в")).toEqual(["прийшов в"]);
    expect(split("в_ Тобі")).toEqual(["в", "Тобі"]);
  });

  it("записи з цифрами не співаються", () => {
    expect(split("Слава (2р.)")).toEqual(["Слава"]);
    expect(split("x2")).toEqual([]);
  });

  it("кроки не налазять і йдуть за порядком", () => {
    const s = syllablesOf("Ти най_ве_личніший, в То_бі ___ життя");
    s.reduce((end, x) => {
      expect(x.from).toBeGreaterThanOrEqual(end);
      expect(x.letter).toBeGreaterThanOrEqual(x.from);
      expect(x.letter).toBeLessThan(x.to);
      return x.to;
    }, 0);
  });
});

describe("«Поділити на склади»: де межа (SONG-190)", () => {
  it.each([
    ["Одне понад усе", "Од_не по_над у_се"],
    ["Ти найвеличніший, Господь", "Ти най_ве_лич_ні_ший, Гос_подь"],
    ["Імʼя", "Ім_ʼя"],
    ["силь\u0301ний", "силь\u0301_ний"],
    ["нагороджений", "на_го_ро_дже_ний"],
    ["сяєш у темряві", "ся_єш у тем_ря_ві"],
    ["Його мій", "Йо_го мій"], // «й» двома символами — не голосна
  ])("%s", (words, out) => expect(divided(words)).toBe(out));

  it("слів, де `_` уже є, чисел і латинки не чіпає; вдруге ділити нічого", () => {
    expect(divided("Не_беса говорять")).toBe("Не_беса го_во_рять");
    expect(divided("Програш2 Jesus Амінь")).toBe("Програш2 Jesus А_мінь");
    expect(bordersOf(divided("Ти найвеличніший, Господь"))).toEqual([]);
  });
});
