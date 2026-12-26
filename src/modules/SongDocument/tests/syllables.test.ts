import { describe, expect, it } from "vitest";
import { bordersOf, syllableText, wordsOf } from "../model/syllables";

const cells = (words: string) => wordsOf(words).map((w) => w.cells.map((c) => c.text).join("·"));
/** Рядок, поділений за правилами. */
const divided = (words: string) =>
  wordsOf(words)
    .flatMap(bordersOf)
    .reduceRight((text, at) => `${text.slice(0, at)}-${text.slice(at)}`, words);

describe("слова й літери рядка (SONG-181)", () => {
  it.each([
    ["Ти, Боже!", ["Т·и", "Б·о·ж·е"]],
    ["Імʼя п'ять", ["І·м·ʼя", "п·'я·т·ь"]],
    ["Його", ["Й·о·г·о"]], // «Й» двома символами
    ["Ім___ʼя", ["І·м·ʼя"]], // `_` — не літера
    ["Слава (2р.) x2 ___", ["С·л·а·в·а"]], // записи з цифрами й самі `_` не співаються
  ])("%s", (words, out) => expect(cells(words)).toEqual(out));

  it("літера складу — сама літера, а не апостроф перед нею, хоч би яким він був", () => {
    for (const a of "'’ʼ`‘") expect(wordsOf(`Ім${a}я`)[0].cells[2]).toEqual({ at: 2, letter: 3, text: `${a}я` });
    expect(wordsOf("ʼ ' _ʼ")).toEqual([]);
  });

  it("на екрані склад — без `_` і розділових знаків з країв", () => {
    expect(syllableText("(Ім___ʼя),", 0, 6)).toBe("Ім");
    expect(syllableText("(Ім___ʼя),", 6, 10)).toBe("ʼя");
  });
});

describe("«Поділити на склади»: де межа (SONG-190)", () => {
  it.each([
    ["Одне понад усе", "Од-не по-над у-се"],
    ["Ти найвеличніший, Господь", "Ти най-ве-лич-ні-ший, Гос-подь"],
    ["Імʼя", "Ім-ʼя"],
    ["Ім‘я", "Ім-‘я"],
    ["силь\u0301ний", "силь\u0301-ний"],
    ["нагороджений", "на-го-ро-дже-ний"],
    ["сяєш у темряві", "ся-єш у тем-ря-ві"],
    ["Його мій", "Йо-го мій"], // «й» двома символами — не голосна
    ["Ім___ʼя Од__не", "Ім___-ʼя Од__-не"], // розтягнутий склад (`SONG-177`) — разом зі своїми `_`
    ["Jesus Амінь", "Jesus А-мінь"], // латинку ділять руками
  ])("%s", (words, out) => expect(divided(words)).toBe(out));
});
