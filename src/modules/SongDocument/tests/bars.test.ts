/**
 * Довжина рядка з тактів акордів (`SONG-131`) і що в рядку має час
 * (`SONG-132`): такт — лише між двома рисками; акорди поза тактами тривалості
 * не мають; рядок без тактів — нульової довжини.
 */
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { barNumber, barsOfTexts, chordStarts, joinClips, layout, lengthLabel, lengthShort, lineBars, lineLength, pulseTicks, readRange, replaceIn, sliceClip, songBars, textKind, withoutPads, writeRange, addLane, linesOf, staffSlotForWrite, tapNote, type Song } from "../model";
import { mergeSpans } from "../editor/chordInk";
import { linePlan } from "../playback/timeline";
import { change, makePair } from "./harness";

const one = (chords: string, ts = "4/4") => barsOfTexts([chords], ts)[0];
/** Довжина рядка в долях. */
const chordPulses = (chords: string, ts: string) => one(chords, ts).ticks / pulseTicks(ts);
const timedSpans = (chords: string) => one(chords).timed;
/** Блоки з часом у долях. */
const chordBlocks = (chords: string, ts: string) => one(chords, ts).blocks.map((b) => ({ ...b, from: b.from / pulseTicks(ts), to: b.to / pulseTicks(ts) }));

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

describe("з часом і без часу (`SONG-132`)", () => {
  it("такти, що займають час, — від риски до риски; сусідні ділять риску", () => {
    expect(timedSpans("| C | G Am")).toEqual([[0, 5]]);
    expect(timedSpans("| C | G |")).toEqual([
      [0, 5],
      [4, 9],
    ]);
    expect(mergeSpans(timedSpans("| C | G |"))).toEqual([[0, 9]]);
  });

  it("акорди поза тактами — без часу, з обох боків", () => {
    expect(timedSpans("Em | C | G")).toEqual([[3, 8]]);
    expect(timedSpans("C  G")).toEqual([]);
    expect(timedSpans("")).toEqual([]);
  });

  it("`!` і хвіст після нього — без часу (`SONG-46`)", () => {
    expect(timedSpans("| C . ! . |")).toEqual([[0, 5]]);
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

/** Довжини рядків у долях 4/4. */
const pulses = (texts: string[], ts = "4/4") => barsOfTexts(texts, ts).map((b) => b.ticks / pulseTicks(ts));
/** Символи з помилкою в кожному рядку. */
const issues = (texts: string[], ts = "4/4") => barsOfTexts(texts, ts).map((b, i) => b.issues.map(([a, z]) => texts[i].slice(a, z)));
const allBars = (texts: string[]) => barsOfTexts(texts, "4/4").flatMap((b) => b.parts.filter((p) => p === p.bar.parts[0]).map((p) => p.bar));

describe("такт крізь кінець рядка (`SONG-174`)", () => {
  const VOVA = ["| . . . D/F#| G . . D/F# |", "| G Am G D/F# |", "| Em  | Em . .", "", "D/F#|G . .", "", "D/F#|G  Am  G   D/F#|Em | Em . . D/F# |", ""];

  it("приклад Вови: усі такти повні, помилок немає", () => {
    const bars = allBars(VOVA);
    expect(bars).toHaveLength(9);
    bars.forEach((b) => expect(b.ticks).toBe(384));
    expect(issues(VOVA).flat()).toEqual([]);
    // Кожен рядок триває свою частину такту (`SONG-131`).
    expect(pulses(VOVA)).toEqual([8, 4, 7, 0, 4, 0, 13, 0]);
  });

  it("слова, порожній рядок і структурна примітка такту не рвуть", () => {
    const { A } = makePair([{ chords: "| C .", words: "Ти" }, {}, { words: "/Приспів" }, { chords: ". . |", words: "святий" }]);
    const bars = songBars(A, "4/4");
    expect(bars.map((b) => b.ticks)).toEqual([192, 0, 0, 192]);
    expect(bars[3].parts[0].bar).toBe(bars[0].parts[0].bar);
    expect(lineBars(layout(A)[3].line, "4/4").parts[0]).toMatchObject({ ln: 3, at: 0, from: 192, to: 384 });
  });

  it("рядок акордів без `|` — рве: з обох боків відкриті краї", () => {
    expect(pulses(["| C .", "G Am", ". . |"])).toEqual([0, 0, 0]);
    expect(issues(["| C .", "G Am", ". . |"])).toEqual([["| C ."], [], [". . |"]]);
  });

  it("`|` на початку наступного рядка закриває відкритий такт", () => {
    expect(pulses(["| C | G . . .", "| Am |"])).toEqual([8, 4]);
    expect(issues(["| C | G . . .", "| Am |"]).flat()).toEqual([]);
  });

  it("попередній закрито — `|` на початку наступного просто межа, а без неї перший запис — теж такт", () => {
    expect(pulses(["| C |", "| Am |"])).toEqual([4, 4]);
    expect(allBars(["| C |", "D | D4 | D2 | D |"])).toHaveLength(5);
    expect(pulses(["| C |", "D | D4 | D2 | D |"])).toEqual([4, 16]);
    expect(issues(["| C |", "| Am |"]).flat()).toEqual([]);
  });

  it("такт на три рядки: частини складаються в рівно повний", () => {
    const bars = barsOfTexts(["| C .", "G", ". . |", "| F |"], "4/4");
    expect(bars.map((b) => b.ticks)).toEqual([0, 0, 0, 384]); // середній рядок без `|` — рве
    const three = barsOfTexts(["| C . . | D", "E F |"], "4/4");
    expect(three[0].ticks + three[1].ticks).toBe(768);
    expect(three.map((b) => b.ticks)).toEqual([512, 256]);
  });

  it("`!` у рядку-продовженні вкорочує той самий такт", () => {
    expect(pulses(["| C .", ". ! |"])).toEqual([2, 1]);
    expect(pulses(["| C !", ". . |"])).toEqual([1, 0]);
  });

  it("крапки на початку продовження тягнуть акорд, після тиші — ні", () => {
    const [a, b] = barsOfTexts(["| C .", ". . |"], "4/4");
    expect(a.blocks).toEqual([{ name: "C", from: 0, to: 192, charFrom: 2, charTo: 5, runs: true }]);
    expect(b.blocks).toEqual([{ name: "C", from: 0, to: 192, charFrom: 0, charTo: 3, tail: true }]);
    expect(barsOfTexts(["| C _", ". . |"], "4/4")[1].blocks).toEqual([]);
  });

  it("час у символах — у кожному рядку від свого початку", () => {
    const [, b] = barsOfTexts(["| Em . .", "D/F# | G |"], "4/4");
    expect(b.timed).toEqual([
      [0, 6],
      [5, 10],
    ]);
    expect(b.knots[0]).toEqual({ tick: 0, char: 0 });
    expect(b.knots[b.knots.length - 1]).toEqual({ tick: 96 + 384, char: 10 });
  });

  it("правка одного рядка змінює довжину сусіднього", () => {
    const { A } = makePair([{ chords: "| C .", words: "Ти" }, { chords: "G . |", words: "святий" }]);
    const len = () => layout(A).map((l) => lineLength(l.line, "4/4"));
    expect(len()).toEqual([4, 4]);
    change(A, () => replaceIn(A, 0, "| C . |"));
    expect(len()).toEqual([8, 8]);
  });
});

describe("відкритий край і помилки (`SONG-175`, `SONG-36`, `SONG-43`)", () => {
  it("край без пари часу не займає і підкреслений", () => {
    expect(pulses(["Bm A G D", "D | D4 | D2 | D |"])).toEqual([0, 12]);
    expect(issues(["Bm A G D", "D | D4 | D2 | D |"])).toEqual([[], ["D |"]]);
    expect(issues(["| C | G Am"])).toEqual([["| G Am"]]);
  });

  it("рядок без `|` не дорікають", () => {
    expect(issues(["C G Am"])).toEqual([[]]);
  });

  it("помилка такту з двох рядків — в обох", () => {
    expect(issues(["| C | G .", "Am | F |"])).toEqual([["| G ."], ["Am |"]]);
  });

  it("чужа риска, що лише закриває такт, не підкреслена", () => {
    expect(issues(["| C . .", "| F |"])).toEqual([["| C . ."], []]);
  });

  it("такт без звуку й порожній такт", () => {
    expect(issues(["| ! . . . | C | |"])).toEqual([["| ! . . . |", "| |"]]);
  });
});

describe("описка не робить рядок словами (`SONG-176`, `SONG-57`)", () => {
  it("`|` і хоча б один акорд — акорди; без жодного — слова", () => {
    expect(textKind("| Вm | G |")).toBe("chords"); // «В» кирилична
    expect(textKind("Вm G")).toBe("words");
    expect(textKind("…співай || - 2р.")).toBe("words");
    expect(textKind("G | слово")).toBe("chords");
    expect(textKind("|")).toBe("words");
    expect(textKind(". . |")).toBe("chords");
    expect(textKind("...")).toBe("words");
    expect(textKind("| Hm | (D/F#) | x2")).toBe("chords");
    expect(textKind("/| C |")).toBe("note");
  });

  it("нерозпізнане займає слот, а такт підкреслено", () => {
    expect(pulses(["| Вm . G . | G |"])).toEqual([8]);
    expect(issues(["| Вm . G . | G |"])).toEqual([["| Вm . G . |"]]);
    expect(issues(["| Hm . (D/F#) . | C | x2"])).toEqual([[]]);
  });
});

describe("`___` у словах (`SONG-177`)", () => {
  it("рядок лишається словами, а без акордів символів не видно", () => {
    expect(textKind("Ім___ʼя,")).toBe("words");
    expect(withoutPads("Од___не по__над у____се")).toBe("Одне понад усе");
  });
});

describe("довжина й номер такту (`SONG-93`, `SONG-98`)", () => {
  it("частка вісімки — дробом", () => {
    expect(lengthShort(14, "4/4")).toBe("1.6");
    expect(lengthShort(14.5, "4/4")).toBe("1.6½");
    expect(lengthShort(16, "4/4")).toBe("2");
    expect(lengthShort(8 + 8 / 3, "4/4")).toBe("1.2⅔");
    expect(lengthShort(0.5, "4/4")).toBe("0.½");
    expect(lengthShort(0, "4/4")).toBe("0");
    expect(lengthLabel(14.5, "4/4")).toBe("1 такт + 6½/8");
  });

  it("номер — за місцем у пісні; після вкороченого такту — з вісімками", () => {
    expect(barNumber(384 * 6, "4/4")).toBe("7");
    expect(barNumber(384 * 5 + 288, "4/4")).toBe("6.6");
  });
});

describe("доріжка табів у такті з двох рядків", () => {
  const seed = () => {
    const { A } = makePair([{ chords: "| C . .", words: "Ти" }, { chords: "G | Am |", words: "святий" }]);
    let id = "";
    change(A, () => (id = addLane(A, "tab", linesOf(A))));
    return { A, id };
  };
  const slot = (A: Song, ln: number, id: string) => staffSlotForWrite("tab", layout(A)[ln].line, id);

  it("нота звучить і в наступному рядку — до кінця такту чи до першої ноти там", () => {
    const { A, id } = seed();
    change(A, () => tapNote(slot(A, 0, id), "4/4", 192, 0, "5", 384));
    const hit = () => linePlan(A, 0, [])!.hits[0];
    expect(linePlan(A, 0, [])!.length).toBe(288);
    expect(hit()).toMatchObject({ tick: 192, length: 192 });
    change(A, () => tapNote(slot(A, 1, id), "4/4", 0, 0, "7", 96));
    expect(hit()).toMatchObject({ tick: 192, length: 96 });
  });

  it("копія такту — одна, а вставляється частинами; назад — та сама", () => {
    const { A, id } = seed();
    change(A, () => {
      tapNote(slot(A, 0, id), "4/4", 96, 0, "5", 96);
      tapNote(slot(A, 1, id), "4/4", 48, 1, "7", 48);
    });
    const parts = songBars(A, "4/4")[0].parts[0].bar.parts;
    const read = () => joinClips("tab", parts.map((p) => readRange("tab", layout(A)[p.ln].line.get(id) as Y.Map<unknown>, "4/4", p.at, p.at + p.to - p.from)));
    const clip = read();
    expect(clip.ticks).toBe(384);
    expect(clip.notes.map((n) => [n.time, n.value])).toEqual([
      [96, "5"],
      [336, "7"],
    ]);
    change(A, () => parts.forEach((p) => writeRange(slot(A, p.ln, id), "4/4", p.at, p.to - p.from, sliceClip(clip, p.from, p.to))));
    expect(read()).toEqual(clip);
  });
});

describe("звідки йде риска до складу (SONG-199)", () => {
  it("перед кожним акордом — у тактах і поза ними, упритул до рисок теж", () => {
    expect(chordStarts("| C | G |")).toEqual([2, 6]);
    expect(chordStarts("Em7   D/F#")).toEqual([0, 6]);
    expect(chordStarts("|C|G Em|")).toEqual([1, 3, 5]);
    expect(chordStarts("(Am H)")).toEqual([0, 4]);
  });
  it("риски, крапки, тиша, неповний такт, повтори й описки — не акорди", () => {
    expect(chordStarts("| C.. _ ! | x2 Гм")).toEqual([2]);
  });
});
