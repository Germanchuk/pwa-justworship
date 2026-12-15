/**
 * Примітки до тексту: запис — на маркері свого рядка тексту, позначка —
 * позиції в спільному тексті пісні, тож при Enter і склеюванні переїжджає
 * лише запис. Назовні адресуються рядком пісні й доріжкою (`words` /
 * `chords`). `expect` фіксує те, ЩО Є.
 */
import { describe, expect, it } from "vitest";
import { Editor } from "slate";
import { change } from "./harness";
import { LaneView } from "../bridge/laneView";
import { addNote, ALL, LaneType, moveNoteTo, noteCounts, notesOf, removeNote, resolveNotes, Song, textLine, textOfLane, updateNote } from "../model";
import { at, setup } from "./testKit";

const SONG = [
  //       0123456789012345678
  { words: "Ти святий, Господь", chords: "Am F       C   G" },
  { words: "Твоє світло серед ночі", chords: "F    C      G     Am" },
];

const note = (song: Song, ln: number, lane: LaneType, from: number, to: number, id: string, visibleFor = ["Оля"]) =>
  change(song, () => addNote(song, ln, lane, from, to, { id, author: "Оля", visibleFor, color: "#F5C518", body: id }));

/** Примітки коротко: доріжка, рядок картки, стан і що зараз позначено. Без очей — усі (як у правці). */
const notes = (song: Song, audience: string[] | null = null) =>
  resolveNotes(song, audience, () => true).map((n) => ({
    id: n.note.id,
    status: n.status,
    at: n.at ? `${n.lane}@${n.at.line}:${n.at.from}-${n.at.to}` : `${n.lane}@${n.line}:втрачено`,
  }));

/** Маркер, що несе записи доріжки `lane` рядка пісні `ln`. */
const holder = (song: Song, ln: number, lane: LaneType) => textLine(song, textOfLane(song, ln, lane)).line;

// З показом «усе» видиме — рядки тексту: 0 — акорди першого рядка, 1 — його слова, 2, 3 — другого.
const enter = (h: LaneView, tl: number, offset: number) => {
  at(h, tl, offset);
  Editor.insertBreak(h.view);
};
const backspace = (h: LaneView, tl: number) => {
  at(h, tl, 0);
  Editor.deleteBackward(h.view);
};
const type = (h: LaneView, tl: number, offset: number, text: string) => {
  at(h, tl, offset);
  Editor.insertText(h.view, text);
};

describe("примітки при Enter і склеюванні", () => {
  it("примітка на хвості слів переїжджає з ним у новий рядок", () => {
    const { net, A } = setup(SONG);
    note(net.A, 0, "words", 11, 18, "тихо"); // «Господь»
    enter(A, 1, 11);
    expect(notes(net.B)).toEqual([{ id: "тихо", status: "visible", at: "words@1:0-7" }]);
    expect(notesOf(holder(net.B, 1, "words"), "words").has("тихо")).toBe(true);
  });

  it("примітка на голові слів лишається на першій частині", () => {
    const { net, A } = setup(SONG);
    note(net.A, 0, "words", 0, 2, "сильно"); // «Ти»
    enter(A, 1, 11);
    expect(notes(net.B)).toEqual([{ id: "сильно", status: "visible", at: "words@0:0-2" }]);
  });

  it("примітка акордів при Enter лишається на першій частині", () => {
    const { net, A } = setup(SONG);
    note(net.A, 0, "chords", 12, 16, "акорд"); // «C   »
    enter(A, 1, 3);
    expect(notes(net.B)).toEqual([{ id: "акорд", status: "visible", at: "chords@0:12-16" }]);
  });

  it("Enter посеред позначеного — позначка лишається першій частині й закінчується на розрізі", () => {
    const { net, A } = setup(SONG);
    note(net.A, 0, "words", 3, 18, "фраза"); // «святий, Господь»
    enter(A, 1, 11);
    expect(notes(net.B)).toEqual([{ id: "фраза", status: "visible", at: "words@0:3-11" }]);
  });

  it("Enter → Backspace — позначка знову на всьому, що була", () => {
    const { net, A } = setup(SONG);
    note(net.A, 0, "words", 3, 18, "фраза");
    enter(A, 1, 11);
    backspace(A, 2);
    expect(notes(net.B)).toEqual([{ id: "фраза", status: "visible", at: "words@0:3-18" }]);
  });

  it("склеювання слів зі словами: запис переїжджає, позначка — ті самі символи", () => {
    const { net, A } = setup([{ words: "Ти святий, Господь" }, { words: "Твоє світло" }]);
    note(net.A, 1, "words", 5, 11, "світло");
    backspace(A, 1);
    expect(notes(net.B)).toEqual([{ id: "світло", status: "visible", at: "words@0:23-29" }]);
    expect(notesOf(holder(net.B, 0, "words"), "words").has("світло")).toBe(true);
  });

  it("слова склеїлись з акордами над ними — рядок став словами, примітка акорду тепер на словах", () => {
    const { net, A } = setup(SONG);
    note(net.A, 1, "words", 5, 11, "світло");
    note(net.A, 1, "chords", 5, 6, "C");
    backspace(A, 3);
    // «F    C      G     Am» (20) + «Твоє світло…»
    expect(notes(net.B)).toEqual([
      { id: "C", status: "visible", at: "words@1:5-6" },
      { id: "світло", status: "visible", at: "words@1:25-31" },
    ]);
  });

  it("дописане по краях позначки в неї не входить", () => {
    const { net, A } = setup(SONG);
    note(net.A, 0, "words", 11, 18, "Господь");
    type(A, 1, 18, "!");
    type(A, 1, 11, "о ");
    expect(notes(net.B)[0].at).toBe("words@0:13-20");
  });

  it("стерли все позначене — примітка втрачена, але лишається на своєму рядку", () => {
    const { net, A } = setup(SONG);
    note(net.A, 0, "words", 0, 2, "Ти");
    at(A, 1, 2);
    Editor.deleteBackward(A.view);
    Editor.deleteBackward(A.view);
    expect(notes(net.B)).toEqual([{ id: "Ти", status: "lost", at: "words@0:втрачено" }]);
  });
});

describe("хто бачить примітку", () => {
  it("приватну бачить лише її адресат, адресну — кожен з адресатів, набір очей — спільне для всіх з набору", () => {
    const { net } = setup(SONG);
    note(net.A, 0, "words", 0, 2, "своя", ["Оля"]);
    note(net.A, 0, "words", 3, 9, "адресна", ["Оля", "Герман"]);
    const ids = (...audience: string[]) => notes(net.B, audience).map((n) => n.id);
    expect(ids("Оля")).toEqual(["своя", "адресна"]);
    expect(ids("Герман")).toEqual(["адресна"]);
    expect(ids("Вова")).toEqual([]);
    expect(ids()).toEqual([]);
    expect(ids("Оля", "Герман")).toEqual(["адресна"]);
  });

  it("давній публічний коментар (`NOTE-3`) не читається — ні чиїми очима, ні в правці (ADR-0022)", () => {
    const { net } = setup(SONG);
    note(net.A, 1, "words", 0, 4, "усім", [ALL]);
    expect(notes(net.B, ["Оля"])).toEqual([]);
    expect(notes(net.B)).toEqual([]);
  });

  it("схована доріжка — схована її примітка", () => {
    const { net } = setup(SONG);
    note(net.A, 0, "chords", 0, 2, "Am");
    note(net.A, 0, "words", 0, 2, "Ти");
    const statuses = resolveNotes(net.B, null, (_, lane) => lane === "words").map((n) => `${n.note.id}:${n.status}`);
    expect(statuses).toEqual(["Am:hidden", "Ти:visible"]);
  });
});

describe("примітки конкурентно", () => {
  it("B позначає хвіст, поки A ділить рядок, — картка над рядком, де тепер позначене", () => {
    const { net, A } = setup(SONG);
    net.unlink();
    enter(A, 1, 11);
    note(net.B, 0, "words", 11, 18, "Господь");
    net.link();
    expect(notes(net.A)).toEqual([{ id: "Господь", status: "visible", at: "words@1:0-7" }]);
    expect(notes(net.B)).toEqual(notes(net.A));
  });

  it("B лишає примітку на рядку, який A в цю мить склеює, — примітка ЗНИКАЄ разом із маркером", () => {
    const { net, A } = setup(SONG);
    net.unlink();
    backspace(A, 3);
    note(net.B, 1, "words", 5, 11, "світло");
    net.link();
    expect(notes(net.A)).toEqual([]);
    expect(notes(net.B)).toEqual([]);
  });

  it("двоє одночасно додають різні примітки на той самий рядок — обидві цілі", () => {
    const { net } = setup(SONG);
    net.unlink();
    note(net.A, 0, "words", 0, 2, "перша");
    note(net.B, 0, "chords", 0, 2, "друга");
    net.link();
    expect(notes(net.A).map((n) => n.id).sort()).toEqual(["друга", "перша"]);
    expect(notes(net.B)).toEqual(notes(net.A));
  });
});

describe("видалення звужує адресатів (NOTE-25, NOTE-32)", () => {
  const owned = (song: Song) => notesOf(holder(song, 0, "words"), "words");
  it("дивлюсь очима Олі — з адресатів зникає лише Оля", () => {
    const { net } = setup(SONG);
    note(net.A, 0, "words", 0, 2, "спільна", ["Оля", "Вова"]);
    change(net.A, () => removeNote(holder(net.A, 0, "words"), "words", owned(net.A).get("спільна")!, ["Оля"]));
    expect(owned(net.B).get("спільна")?.visibleFor).toEqual(["Вова"]);
  });
  it("не лишилось адресатів — примітка зникає", () => {
    const { net } = setup(SONG);
    note(net.A, 0, "words", 0, 2, "своя", ["Оля"]);
    change(net.A, () => removeNote(holder(net.A, 0, "words"), "words", owned(net.A).get("своя")!, ["Оля"]));
    expect(owned(net.B).size).toBe(0);
  });
});

describe("меню позначки (NOTE-4, NOTE-37, NOTE-42, NOTE-43)", () => {
  it("колір, текст і адресати міняються в тому самому записі", () => {
    const { net } = setup(SONG);
    note(net.A, 0, "words", 0, 2, "п", ["Оля"]);
    change(net.A, () => updateNote(holder(net.A, 0, "words"), "words", "п", { color: "strike", body: "тихо", visibleFor: ["Оля", "Вова"] }));
    const got = notesOf(holder(net.B, 0, "words"), "words").get("п")!;
    expect([got.color, got.body, got.visibleFor, got.author, got.quote]).toEqual(["strike", "тихо", ["Оля", "Вова"], "Оля", "Ти"]);
  });

  it("нова область — та сама примітка на іншому рядку й доріжці", () => {
    const { net } = setup(SONG);
    note(net.A, 0, "words", 0, 2, "п", ["Оля"]);
    change(net.A, () => moveNoteTo(net.A, holder(net.A, 0, "words"), "words", "п", 1, "chords", 5, 6));
    expect(notes(net.B, ["Оля"])).toEqual([{ id: "п", status: "visible", at: "chords@1:5-6" }]);
    const got = notesOf(holder(net.B, 1, "chords"), "chords").get("п")!;
    expect([got.body, got.author, got.visibleFor, got.quote]).toEqual(["п", "Оля", ["Оля"], "C"]);
    expect(notesOf(holder(net.B, 0, "words"), "words").has("п")).toBe(false);
  });
});

describe("якорі в правці й числа у виборі очей (NOTE-15, NOTE-45)", () => {
  it("без адресатів (правка) — усі записи, чиї б не були; з адресатами — лише їхні", () => {
    const { net } = setup(SONG);
    note(net.A, 0, "words", 0, 2, "моя", ["Вова"]);
    note(net.A, 0, "words", 3, 9, "чужа", ["Оля"]);
    expect(resolveNotes(net.A, null, () => true).map((n) => n.note.id)).toEqual(["моя", "чужа"]);
    expect(resolveNotes(net.A, ["Вова"], () => true).map((n) => n.note.id)).toEqual(["моя"]);
  });

  it("разом із відміченими і (особисто); публічні не рахуються", () => {
    const { net } = setup(SONG);
    note(net.A, 0, "words", 0, 2, "спільна", ["Оля", "Вова"]);
    note(net.A, 0, "words", 3, 9, "Олі", ["Оля"]);
    note(net.A, 1, "words", 0, 4, "усім", [ALL]);
    expect(noteCounts(net.A, ["Вова"], "Вова")).toEqual({ together: 1, own: 1 });
    expect(noteCounts(net.A, ["Вова"], "Оля")).toEqual({ together: 1, own: 2 });
    expect(noteCounts(net.A, ["Вова"], "Петро")).toEqual({ together: 0, own: 0 });
  });
});
