import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addNote, appendLines, keyShift, layout, readMeta, resolveNotes, songOf, writeMeta } from "../../model";
import { transposeSong } from "./transposeSong";

describe("зміна тональності гри (KEY-2, KEY-21)", () => {
  it("перетоновує акорди на своїх місцях, примітка на акорді лишається на ньому", () => {
    const song = songOf(new Y.Doc());
    song.doc.transact(() => appendLines(song, [{ chords: "| C . G . | Am |", words: "Ти святий" }]));
    writeMeta(song.doc, { key: "C" });
    // «G» — символи 6…7
    song.doc.transact(() => addNote(song, 0, "chords", 6, 7, { id: "n", author: "Оля", visibleFor: ["Оля"], color: "#F5C518", body: "тут" }));

    transposeSong(song, "C", "D");

    expect(layout(song)[0].chords).toBe("| D . A . | Bm |");
    expect(readMeta(song.doc).key).toBe("D");
    const [note] = resolveNotes(song, ["Оля"], () => true);
    expect(note.at).toEqual({ line: 0, from: 6, to: 7 });
  });

  it("примітка на кількох акордах розтягується разом із довшими акордами", () => {
    const song = songOf(new Y.Doc());
    song.doc.transact(() => appendLines(song, [{ chords: "C   F   G   C", words: "Алилуя" }]));
    // «F   G» — символи 4…9
    song.doc.transact(() => addNote(song, 0, "chords", 4, 9, { id: "n", author: "Оля", visibleFor: ["Оля"], color: "#F5C518", body: "" }));

    transposeSong(song, "C", "C#");

    const text = layout(song)[0].chords;
    const [note] = resolveNotes(song, ["Оля"], () => true);
    expect(text).toBe("C#  F#  G#  C#");
    expect(text.slice(note.at!.from, note.at!.to)).toBe("F#  G#");
    transposeSong(song, "C#", "C");
    const [back] = resolveNotes(song, ["Оля"], () => true);
    expect(layout(song)[0].chords.slice(back.at!.from, back.at!.to)).toBe("F   G");
  });
});

describe("акорд лишається над своєю літерою (KEY-23)", () => {
  /** Рядок пісні після кожної зі змін тональності. */
  const through = (chords: string, words: string, ...keys: string[]) => {
    const song = songOf(new Y.Doc());
    song.doc.transact(() => appendLines(song, [{ chords, words }]));
    return keys.slice(1).map((key, i) => {
      transposeSong(song, keys[i], key);
      return [layout(song)[0].chords, layout(song)[0].words];
    });
  };

  it.each([
    ["є зайві пробіли — забирає їх, слова ті самі", "C    G", "Ти святий", "C#   G#", "Ти святий"],
    ["пробіл забирає одразу після назви — крапки стоять", "| C  . G |", "Ти святий", "| C# . G# |", "Ти святий"],
    ["тісно посеред слова — `_`", "C G", "Небеса", "C# G#", "Не_беса"],
    ["тісно після апострофа — він іде з літерою", "Am G", "Ім'я", "A#m G#", "Ім_'я"],
    ["тісно, а поруч є пробіл між словами — ширшає він", "C . G", "О Боже", "C# . G#", "О  Боже"],
    ["уже є `_` — довшає він", "C . G", "О_твій", "C# . G#", "О__твій"],
    ["тісно в кількох місцях", "C F G", "Небеса", "C# F# G#", "Не_бе_са"],
    ["риски впритул", "|C|G|", "Небеса", "|C#|G#|", "Неб_еса"],
    ["риски впритул, а біля риски пробіл — він зайвий", "|C |G |", "Небеса", "|C#|G# |", "Небеса"],
    ["під наступним акордом слів уже немає", "C G", "Ти", "C# G#", "Ти"],
    ["слів немає зовсім", "| C   | G |", "", "| C#   | G# |", ""],
  ])("%s", (_, chords, words, toChords, toWords) => expect(through(chords, words, "C", "Csharp")).toEqual([[toChords, toWords]]));

  it("коротша назва лишає після себе пробіл: слова не міняються, і вдруге місця вистачає", () => {
    const there = ["C# G#", "Не_беса"];
    const back = ["C  G", "Не_беса"];
    expect(through("C G", "Небеса", "C", "Csharp", "C", "Csharp", "C")).toEqual([there, back, there, back]);
    expect(through("|C#|G#|", "Небеса", "Csharp", "C", "Csharp")).toEqual([["|C |G|", "Небеса"], ["|C#|G#|", "Небеса"]]);
    expect(through("C#.. G#", "О небеса", "Csharp", "C", "Csharp")).toEqual([["C .. G", "О небеса"], ["C#.. G#", "О небеса"]]);
  });
});

describe("вокал їде за тональністю (KEY-22)", () => {
  it.each([
    ["C", "D", 2],
    ["C", "A", -3],
    ["C", "Fsharp", 6],
    ["Fsharp", "C", -6],
    ["A", "C", 3],
    ["C#", "Csharp", 0],
  ])("%s → %s: %i", (from, to, by) => expect(keyShift(from, to)).toBe(by));
});
