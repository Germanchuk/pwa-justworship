/**
 * Примітка в двох координатах (ADR-0022, ADR-0023): позначка в тексті пісні й
 * проміжок часу на доріжках адресатів у смузі. Головну вибирає сітка: крайні
 * рядки з тактами — час (записаний у смузі чи виведений з позначки: акорди —
 * за тактами, слова — пропорційно), без тактів — текст. Показ (`NOTE-51`):
 * головний текст — рівно виділене; головний час — між межами всі рядки тексту,
 * крайні — акорди й слова обрізані на місці межі, в одному рядку — акорди.
 * Позначка зі смуги — від акордів першого рядка до слів останнього, картка над
 * акордами. Структурні примітки в позначці участі не беруть (`NOTE-57`).
 * `expect` фіксує те, ЩО Є.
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
import { textRange, type TextNote } from "../model/notes/marks";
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

  it("в одному рядку з акордів у слова — рівно виділене: акорди від межі, слова до межі", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteText(A, { line: 0, offset: 6 }, { line: 1, offset: 18 }, fields("обидва")));
    expect(place(A, "обидва")).toEqual({ time: `0:${BAR}-0:${2 * BAR}`, text: ["0:6-9", "1:0-18"], lead: "text" });
  });

  it("крізь рядки зі слів — рівно виділене: акорди над першим рядком ні, між рядками — так; картка над словами", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteText(A, { line: 1, offset: 9 }, { line: 3, offset: 5 }, fields("крізь")));
    expect(place(A, "крізь")).toEqual({ time: `0:${BAR}-1:${Math.round((5 / 17) * 2 * BAR)}`, text: ["1:9-18", "2:0-9", "3:0-5"], lead: "text" });
    const v = resolveNotes(A, null, () => true).find((n) => n.note.id === "крізь")!;
    expect([v.lane, v.at]).toEqual(["words", { line: 0, from: 9, to: 18 }]);
  });

  it("структурна примітка між межами — не підсвічена (`NOTE-57`)", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteText(A, { line: 3, offset: 0 }, { line: 6, offset: 6 }, fields("крізь")));
    change(A, () => addNoteSpan(A, { start: { ln: 1, tick: BAR }, end: { ln: 3, tick: BAR } }, fields("смуга")));
    expect(place(A, "крізь")).toEqual({ time: `1:0-3:${BAR}`, text: ["3:0-17", "5:0-5", "6:0-6"], lead: "text" });
    expect(place(A, "смуга")).toEqual({ time: `1:${BAR}-3:${BAR}`, text: ["2:6-9", "3:8-17", "5:0-5", "6:0-6"], lead: "time" });
  });

  it("крайній рядок зробили структурним — межа на краю найближчого позначеного", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteText(A, { line: 3, offset: 5 }, { line: 6, offset: 6 }, fields("п")));
    change(A, () => replaceIn(A, 3, "/Твоє світло серед"));
    // Слова стали назвою й відійшли від своїх акордів — рядків пісні на один більше.
    expect(place(A, "п")).toEqual({ time: `4:0-4:${BAR}`, text: ["5:0-5", "6:0-6"], lead: "text" });
  });

  it("весь позначений рядок зробили структурним — позначене зникло; прибрали `/` — повернулось", () => {
    const { A } = makePair([{ words: "Приспів" }, { chords: "| C |", words: "Алилуя" }]);
    change(A, () => addNote(A, 0, "words", 0, 7, fields("п")));
    const status = () => resolveNotes(A, null, () => true)[0].status;
    change(A, () => A.text.insert(1, "/"));
    expect([textLines(A)[0].kind, status()]).toEqual(["note", "lost"]);
    change(A, () => A.text.delete(1, 1));
    expect([textLines(A)[0].kind, status()]).toEqual(["words", "visible"]);
  });

  it("рядок лише з акордів — за його тактами", () => {
    const { A } = makePair([{ chords: "| C | C |" }, { chords: "| C |", words: "Слава" }]);
    change(A, () => addNoteText(A, { line: 0, offset: 0 }, { line: 2, offset: 3 }, fields("акорди")));
    expect(place(A, "акорди")).toEqual({ time: `0:0-1:${Math.round((3 / 5) * BAR)}`, text: ["0:0-9", "1:0-5", "2:0-3"], lead: "text" });
  });

  it("головний текст: змінились такти — час іде за ними, позначка в тексті та сама", () => {
    const { A } = makePair(SEED);
    change(A, () => addNote(A, 0, "words", 0, 9, fields("пів")));
    setBars(A, 0, 32); // чотири такти
    expect(place(A, "пів")).toEqual({ time: `0:0-0:${2 * BAR}`, text: ["1:0-9"], lead: "text" });
  });
});

describe("з часу в текст — правили в смузі", () => {
  it("поставили в смузі — час головний; позначку в тексті переписано з нього: від акордів першого рядка до слів останнього", () => {
    const { A, B } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: BAR }, end: { ln: 1, tick: BAR } }, fields("смуга", ["Вася"])));
    expect(place(B, "смуга")).toEqual({ time: `0:${BAR}-1:${BAR}`, text: ["0:6-9", "1:9-18", "2:0-3", "3:0-9"], lead: "time" });
    // Акорди — частина виділеного: позначка (її бачить і давній застосунок) — з другого «C».
    const { note } = findNote(B, "смуга")!;
    expect(textEnds(B, note as TextNote)).toEqual({ a: { line: 0, offset: 6 }, f: { line: 3, offset: 9 } });
  });

  it("поставили в смузі крізь рядки — картка над акордами першого рядка; сховали акорди — над словами", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: BAR }, end: { ln: 1, tick: BAR } }, fields("смуга")));
    const card = (shown: (line: number, lane: string) => boolean) => {
      const v = resolveNotes(A, null, shown).find((n) => n.note.id === "смуга")!;
      return [v.lane, v.at, v.status];
    };
    expect(card(() => true)).toEqual(["chords", { line: 0, from: 6, to: 9 }, "visible"]);
    expect(card((_, lane) => lane !== "chords")).toEqual(["words", { line: 0, from: 9, to: 18 }, "visible"]);
  });

  it("давній запис зі смуги з позначкою на словах — картка однаково над акордами, відкриття нічого не пише", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: BAR }, end: { ln: 1, tick: BAR } }, fields("давня")));
    const { holder, note } = findNote(A, "давня")!;
    // Як писала смуга до 2.26.2: позначка з першого слова.
    change(A, () => {
      notesOf(holder, "words").delete("давня");
      notesOf(textLines(A)[1].line, "words").set("давня", { ...note, ...textRange(A, { line: 1, offset: 9 }, { line: 3, offset: 9 }) });
    });
    let updates = 0;
    A.doc.on("update", () => updates++);
    const v = resolveNotes(A, null, () => true).find((n) => n.note.id === "давня")!;
    expect([v.lane, v.at]).toEqual(["chords", { line: 0, from: 6, to: 9 }]);
    expect(updates).toBe(0);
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
    // Позначка — з акордів рядка, тож і запис на маркері рядка акордів.
    expect(notesOf(textLines(A)[2].line, "words").has("п")).toBe(true);

    change(A, () => moveNoteText(A, textLines(A)[2].line, "words", "п", { line: 1, offset: 0 }, { line: 1, offset: 9 }));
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

  it("склеїли рядки пісні: слова першого з тактами другого — рядок акордів (`SONG-176`), примітка другого живе в його часі", () => {
    const { A } = makePair([{ chords: "| C |", words: "Ти святий" }, { chords: "| C |", words: "Господь" }]);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: 96 }, end: { ln: 1, tick: 96 } }, fields("крізь")));
    change(A, () => addNoteSpan(A, { start: { ln: 1, tick: 96 }, end: { ln: 1, tick: 192 } }, fields("друга")));
    // Склеїти рядок 1 з 0 цілком: акорди, потім слова.
    change(A, () => {
      const { first } = layout(A)[1];
      mergeLine(A, first);
      mergeLine(A, first);
    });
    expect(layout(A).map((l) => l.chords)).toEqual(["| C |", "Ти святий| C |Господь"]);
    // Рядка кінця «крізь» немає — місце з позначки в тексті: вона вціліла.
    expect(place(A, "крізь")?.text).toEqual(["0:2-5", "1:0-16"]);
    // «Друга» — у тому самому маркері, тож час її той самий.
    expect(place(A, "друга")?.time).toBe("1:96-1:192");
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
  it("рядок без тактів — час увесь рядок; позначили слова — слова, з акордів у слова — рівно виділене", () => {
    const { A } = makePair([{ chords: "G      C", words: "Понад усе Ти" }]);
    change(A, () => addNote(A, 0, "words", 6, 9, fields("усе")));
    change(A, () => addNoteText(A, { line: 0, offset: 7 }, { line: 1, offset: 12 }, fields("C")));
    expect(place(A, "усе")).toEqual({ time: "0:0-0:1000000000", text: ["1:6-9"], lead: "text" });
    expect(place(A, "C")).toEqual({ time: "0:0-0:1000000000", text: ["0:7-8", "1:0-12"], lead: "text" });
  });

  it("записаний у смузі час — поки є сітка; такти стерли — примітка на своїй позначці (від правки в акордах до слів)", () => {
    const { A } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: BAR }, end: { ln: 0, tick: 2 * BAR } }, fields("смуга")));
    expect(place(A, "смуга")).toEqual({ time: `0:${BAR}-0:${2 * BAR}`, text: ["0:6-9"], lead: "time" });
    // Рядок акордів переписали цілком — початок позначки зсунувся на початок правки.
    change(A, () => replaceIn(A, layout(A)[0].first, "C   C"));
    expect(place(A, "смуга")).toEqual({ time: "0:0-0:1000000000", text: ["0:0-5", "1:0-18"], lead: "time" });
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
