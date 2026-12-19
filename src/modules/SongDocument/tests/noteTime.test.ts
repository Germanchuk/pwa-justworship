/**
 * Примітка в двох координатах (ADR-0022, ADR-0023): позначка в тексті пісні й
 * проміжок часу на доріжках адресатів у смузі. Головну вибирає сітка: крайні
 * рядки з тактами — час (записаний у смузі чи виведений з позначки: акорди —
 * за тактами, слова — пропорційно), без тактів — текст. Показ: між межами всі
 * рядки тексту, крайні — акорди й слова обрізані на місці межі (`NOTE-51`);
 * в одному рядку пісні — один підрядок: де межі (акорди чи слова), а поставлена
 * в смузі — акорди. Лише структурна примітка — уся частина під нею. `expect`
 * фіксує те, ЩО Є.
 */
import { describe, expect, it } from "vitest";
import {
  addNote,
  addNoteSpan,
  addNoteText,
  findNote,
  laneNotes,
  layout,
  mergeLine,
  moveNoteText,
  notesOf,
  removeNote,
  replaceIn,
  resolveNotes,
  setNoteSpan,
  splitLine,
  textLines,
  undo,
  undoable,
  type NoteFields,
  type Song,
} from "../model";
import { textEnds } from "../model/notes/time";
import type { TextNote } from "../model/notes/marks";
import { change, makePair, setBars } from "./harness";

/** Такт `4/4` у тіках. */
const BAR = 384;
const SEED = [
  //                              0123456789012345678
  { chords: "| C | C |", words: "Ти святий, Господь" }, // рядок 0: тексти 0, 1
  { chords: "| C | C |", words: "Твоє світло серед" }, //  рядок 1: тексти 2, 3
  { words: "/Приспів" }, //                                 рядок 2: текст 4
  { chords: "| C |", words: "Алилуя" }, //                  рядок 3: тексти 5, 6
  { chords: "| C |", words: "Амінь" }, //                   рядок 4: тексти 7, 8
  { words: "/Кінець" }, //                                  рядок 5: текст 9
  { chords: "| C |", words: "Слава" }, //                   рядок 6: тексти 10, 11
];

const fields = (id: string, visibleFor = ["Оля"]): NoteFields => ({ id, author: "Герман", visibleFor, color: "#F5C518", body: id });

/** Де примітка зараз: «рядок:тік–рядок:тік» у часі й шматки «рядок тексту:від-до». */
function place(song: Song, id: string) {
  const n = resolveNotes(song, null, () => true).find((v) => v.note.id === id);
  if (!n) return null;
  const s = n.span;
  return {
    time: s ? `${s.start.ln}:${s.start.tick}-${s.end.ln}:${s.end.tick}` : null,
    text: n.pieces.map((p) => `${p.tl}:${p.from}-${p.to}`),
    lead: n.note.lead ?? "text",
  };
}

describe("з тексту в час — слова пропорційно, акорди за тактами", () => {
  it("пів слів рядка — пів його тактів; увесь рядок — усі; показ — лише на словах", () => {
    const { A, B } = makePair(SEED);
    change(A, () => addNote(A, 0, "words", 0, 9, fields("пів")));
    change(A, () => addNote(A, 1, "words", 0, 17, fields("увесь")));
    expect(place(B, "пів")).toEqual({ time: `0:0-0:${BAR}`, text: ["1:0-9"], lead: "text" });
    expect(place(B, "увесь")).toEqual({ time: `1:0-1:${2 * BAR}`, text: ["3:0-17"], lead: "text" });
  });

  it("позначка на акорді — точно його такт; показ — лише на акордах", () => {
    const { A } = makePair(SEED);
    change(A, () => addNote(A, 0, "chords", 6, 9, fields("C")));
    // Другий «C» — другий такт.
    expect(place(A, "C")).toEqual({ time: `0:${BAR}-0:${2 * BAR}`, text: ["0:6-9"], lead: "text" });
  });

  it("в одному рядку з акордів у слова — обидва підрядки, обрізані на місці меж", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteText(A, { line: 0, offset: 6 }, { line: 1, offset: 18 }, fields("обидва")));
    expect(place(A, "обидва")).toEqual({ time: `0:${BAR}-0:${2 * BAR}`, text: ["0:6-9", "1:9-18"], lead: "text" });
  });

  it("крізь рядки: від середини першого до середини другого — акорди й слова обох, обрізані на місці меж", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteText(A, { line: 1, offset: 9 }, { line: 3, offset: 5 }, fields("крізь")));
    expect(place(A, "крізь")).toEqual({ time: `0:${BAR}-1:${Math.round((5 / 17) * 2 * BAR)}`, text: ["0:6-9", "1:9-18", "2:0-3", "3:0-5"], lead: "text" });
  });

  it("між межами підсвічено все — акорди, слова, структурну примітку", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteText(A, { line: 3, offset: 0 }, { line: 6, offset: 6 }, fields("приспів")));
    expect(place(A, "приспів")).toEqual({ time: `1:0-3:${BAR}`, text: ["2:0-9", "3:0-17", "4:0-8", "5:0-5", "6:0-6"], lead: "text" });
  });

  it("позначено лише структурну примітку — уся частина під нею, до наступної", () => {
    const { A } = makePair(SEED);
    change(A, () => addNote(A, 2, "words", 1, 8, fields("секція")));
    expect(place(A, "секція")).toEqual({ time: `3:0-4:${BAR}`, text: ["4:1-8"], lead: "text" });
  });

  it("рядок лише з акордів — за його тактами", () => {
    const { A } = makePair([{ chords: "| C | C |" }, { chords: "| C |", words: "Слава" }]);
    change(A, () => addNoteText(A, { line: 0, offset: 0 }, { line: 2, offset: 3 }, fields("акорди")));
    expect(place(A, "акорди")).toEqual({ time: `0:0-1:${Math.round((3 / 5) * BAR)}`, text: ["0:0-9", "1:0-3", "2:0-3"], lead: "text" });
  });

  it("головний текст: змінились такти — час іде за ними, позначка в тексті та сама", () => {
    const { A } = makePair(SEED);
    change(A, () => addNote(A, 0, "words", 0, 9, fields("пів")));
    setBars(A, 0, 32); // чотири такти
    expect(place(A, "пів")).toEqual({ time: `0:0-0:${2 * BAR}`, text: ["1:0-9"], lead: "text" });
  });
});

describe("з часу в текст — правили в смузі", () => {
  it("поставили в смузі — час головний; позначку в тексті переписано до найближчих літер (і давній застосунок бачить її)", () => {
    const { A, B } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: BAR }, end: { ln: 1, tick: BAR } }, fields("смуга", ["Вася"])));
    expect(place(B, "смуга")).toEqual({ time: `0:${BAR}-1:${BAR}`, text: ["0:6-9", "1:9-18", "2:0-3", "3:0-9"], lead: "time" });
    // Давній застосунок читає лише позначку (`anchor`) — з першого символу.
    const { note } = findNote(B, "смуга")!;
    expect(textEnds(B, note as TextNote)).toEqual({ a: { line: 1, offset: 9 }, f: { line: 3, offset: 9 } });
  });

  it("головний час: змінились такти — час той самий, позначка в тексті йде за ним", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: 0 }, end: { ln: 0, tick: BAR } }, fields("смуга")));
    setBars(A, 0, 32);
    expect(place(A, "смуга")).toEqual({ time: `0:0-0:${BAR}`, text: ["0:0-3"], lead: "time" });
  });

  it("нові межі в смузі — запис переїжджає на рядок початку; правка області в аркуші — головним знову текст", () => {
    const { A } = makePair(SEED);
    change(A, () => addNote(A, 0, "words", 0, 9, fields("п")));
    const holder = findNote(A, "п")!.holder;
    change(A, () => setNoteSpan(A, holder, "п", { start: { ln: 1, tick: 0 }, end: { ln: 1, tick: BAR } }));
    expect(place(A, "п")).toEqual({ time: `1:0-1:${BAR}`, text: ["2:0-3"], lead: "time" });
    expect(notesOf(textLines(A)[3].line, "words").has("п")).toBe(true);

    change(A, () => moveNoteText(A, textLines(A)[3].line, "words", "п", { line: 1, offset: 0 }, { line: 1, offset: 9 }));
    expect(place(A, "п")).toEqual({ time: `0:0-0:${BAR}`, text: ["1:0-9"], lead: "text" });
    const { note } = findNote(A, "п")!;
    expect([note.span, note.lead, note.body, note.author]).toEqual([undefined, undefined, "п", "Герман"]);
  });

  it("undo правки в смузі повертає межі", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: 0 }, end: { ln: 0, tick: BAR } }, fields("п")));
    undoable(A, () => setNoteSpan(A, findNote(A, "п")!.holder, "п", { start: { ln: 1, tick: 0 }, end: { ln: 1, tick: BAR } }));
    undo(A);
    expect(place(A, "п")?.time).toBe(`0:0-0:${BAR}`);
  });
});

describe("рядки змінюються — час примітки, як у задуму", () => {
  it("Enter у рядку, де примітка до кінця, — вона тягнеться й на нову частину", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 1, tick: 0 }, end: { ln: 1, tick: 2 * BAR } }, fields("до кінця")));
    change(A, () => splitLine(A, { line: 3, offset: 4 }));
    expect(layout(A)[2].words).toBe(" світло серед");
    expect(place(A, "до кінця")?.time).toMatch(/^1:0-2:/);
  });

  it("склеїли рядки пісні: кінець у другому — до кінця першого; уся в другому — місце з тексту, бо такти другого стали словами", () => {
    const { A } = makePair([{ chords: "| C |", words: "Ти святий" }, { chords: "| C |", words: "Господь" }]);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: 96 }, end: { ln: 1, tick: 96 } }, fields("крізь")));
    change(A, () => addNoteSpan(A, { start: { ln: 1, tick: 96 }, end: { ln: 1, tick: 192 } }, fields("друга")));
    // Склеїти рядок 1 з 0 цілком: акорди, потім слова.
    change(A, () => {
      const { first } = layout(A)[1];
      mergeLine(A, first);
      mergeLine(A, first);
    });
    expect(layout(A)[0].words).toBe("Ти святий| C |Господь");
    expect(place(A, "крізь")?.time).toBe(`0:96-0:${BAR}`);
    // «осп» з «Господь» — тепер символи 15–18 слів першого рядка.
    // Час — з «осп» у словах пропорційно; показ — на словах, де позначка.
    expect(place(A, "друга")).toEqual({ time: `0:${Math.round((15 / 21) * BAR)}-0:${Math.round((18 / 21) * BAR)}`, text: ["1:15-18"], lead: "time" });
  });
});

describe("доріжки адресатів", () => {
  it("на смузі — кожна примітка з місцем у часі, хоч би чиїми очима дивились", () => {
    const { A } = makePair(SEED);
    change(A, () => addNote(A, 0, "words", 0, 9, fields("Олі", ["Оля"])));
    change(A, () => addNoteSpan(A, { start: { ln: 1, tick: 0 }, end: { ln: 1, tick: BAR } }, fields("двом", ["Вася", "Оля"])));
    expect(laneNotes(A).map((n) => [n.note.id, n.note.visibleFor])).toEqual([
      ["Олі", ["Оля"]],
      ["двом", ["Вася", "Оля"]],
    ]);
  });

  it("хрестик на доріжці Васі прибирає лише Васю", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 1, tick: 0 }, end: { ln: 1, tick: BAR } }, fields("двом", ["Вася", "Оля"])));
    const { holder, note } = findNote(A, "двом")!;
    change(A, () => removeNote(holder, "words", note, ["Вася"]));
    expect(findNote(A, "двом")?.note.visibleFor).toEqual(["Оля"]);
  });
});

describe("давні записи", () => {
  it("позначка без `across` (до ADR-0022) — лише в рядку першого символу, як і раніше", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteText(A, { line: 1, offset: 9 }, { line: 3, offset: 5 }, fields("давня")));
    const { holder, note } = findNote(A, "давня")!;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { across, ...old } = note;
    change(A, () => notesOf(holder, "words").set("давня", old));
    expect(place(A, "давня")).toEqual({ time: `0:${BAR}-0:${2 * BAR}`, text: ["1:9-18"], lead: "text" });
  });
});

describe("сітка вибирає головну (ADR-0023)", () => {
  it("рядок без тактів — час увесь рядок; позначили слова — слова, з акордів у слова — та сама колонка", () => {
    const { A } = makePair([{ chords: "G      C", words: "Понад усе Ти" }]);
    change(A, () => addNote(A, 0, "words", 6, 9, fields("усе")));
    change(A, () => addNoteText(A, { line: 0, offset: 7 }, { line: 1, offset: 12 }, fields("C")));
    expect(place(A, "усе")).toEqual({ time: "0:0-0:1000000000", text: ["1:6-9"], lead: "text" });
    expect(place(A, "C")).toEqual({ time: "0:0-0:1000000000", text: ["0:7-8", "1:7-12"], lead: "text" });
  });

  it("записаний у смузі час — поки є сітка; такти стерли — примітка на своїх словах", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: BAR }, end: { ln: 0, tick: 2 * BAR } }, fields("смуга")));
    expect(place(A, "смуга")).toEqual({ time: `0:${BAR}-0:${2 * BAR}`, text: ["0:6-9"], lead: "time" });
    change(A, () => replaceIn(A, layout(A)[0].first, "C   C"));
    expect(place(A, "смуга")).toEqual({ time: "0:0-0:1000000000", text: ["1:9-18"], lead: "time" });
  });

  it("картка — над рядком позначки: позначили слово — над словами, акорд — над акордами; сховали його доріжку — схована", () => {
    const { A } = makePair(SEED);
    change(A, () => addNote(A, 0, "words", 0, 9, fields("слово")));
    change(A, () => addNote(A, 1, "chords", 2, 3, fields("акорд")));
    const noChords = (_: number, lane: string) => lane !== "chords";
    const card = (id: string, shown: (line: number, lane: string) => boolean = () => true) => {
      const v = resolveNotes(A, null, shown).find((n) => n.note.id === id)!;
      return [v.lane, v.at, v.status];
    };
    expect(card("слово")).toEqual(["words", { line: 0, from: 0, to: 9 }, "visible"]);
    expect(card("акорд")).toEqual(["chords", { line: 1, from: 2, to: 3 }, "visible"]);
    expect(card("акорд", noChords)[2]).toBe("hidden");
  });

  it("поставлена в смузі в одному рядку — на акордах; сховали акорди — на словах", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: BAR }, end: { ln: 0, tick: 2 * BAR } }, fields("смуга")));
    const view = (shown: (line: number, lane: string) => boolean) => {
      const v = resolveNotes(A, null, shown).find((n) => n.note.id === "смуга")!;
      return [v.lane, v.pieces.map((p) => `${p.tl}:${p.from}-${p.to}`), v.status];
    };
    expect(view(() => true)).toEqual(["chords", ["0:6-9"], "visible"]);
    expect(view((_, lane) => lane !== "chords")).toEqual(["words", ["1:9-18"], "visible"]);
  });
});
