/**
 * Правила рядків тексту (ADR-0013) — через видиме дерево, як у користувача.
 * Два учасники на двох копіях моделі в Yjs. `expect` фіксує те, ЩО Є.
 *
 * Рядки тексту SONG: 0 акорди · 1 слова · 2 акорди · 3 слова; рядки пісні —
 * дві пари.
 */
import { describe, expect, it } from "vitest";
import { Editor, Transforms } from "slate";
import { change } from "./harness";
import { LaneView } from "../bridge/laneView";
import { layout, lineKind, removeLine } from "../model";
import { at, CHORDS, deleteSelection, doc, rows, setup, texts, WORDS } from "./testKit";

const SONG = [
  //       0123456789012345678
  { words: "Ти святий, Господь", chords: "Am F       C   G", dynamics: "calm" as const },
  { words: "Твоє світло серед ночі", chords: "F    C      G     Am" },
];

const enter = (h: LaneView, ln: number, offset: number) => {
  at(h, ln, offset);
  Editor.insertBreak(h.view);
};
const backspace = (h: LaneView, ln: number) => {
  at(h, ln, 0);
  Editor.deleteBackward(h.view);
};
const type = (h: LaneView, ln: number, offset: number, text: string) => {
  at(h, ln, offset);
  Editor.insertText(h.view, text);
};

describe("Enter і Backspace", () => {
  it("Enter посеред слів: перша частина лишає акорди й динаміку, задум тягнеться й на другу", () => {
    const { net, A } = setup(SONG);
    enter(A, 1, 11);
    expect(rows(net.B).slice(0, 2)).toEqual([
      { chords: "Am F       C   G", words: "Ти святий, ", dynamics: "calm" },
      { chords: "", words: "Господь", dynamics: "calm" },
    ]);
  });

  it("Enter → Backspace повертає рівно те, що було", () => {
    const { net, A } = setup(SONG);
    const before = rows(net.B);
    enter(A, 1, 11);
    backspace(A, 2);
    expect(rows(net.B)).toEqual(before);
  });

  it("Backspace на початку рядка акордів склеює його з рядком слів вище — виходить рядок слів", () => {
    const { net, A } = setup(SONG);
    backspace(A, 2);
    expect(texts(net.B)).toEqual(["c:Am F       C   G", "w:Ти святий, ГосподьF    C      G     Am", "w:Твоє світло серед ночі"]);
  });
});

describe("порожній рядок, /примітка, видалення кількох рядків", () => {
  it("що є відрізком, визначає вміст рядка", () => {
    const { net } = setup([
      { words: "Слова" },
      { words: "", chords: "Am  G" },
      { words: "" },
      { words: "/Приспів" },
      { words: "/ x2 ", chords: "C" },
    ]);
    // Акорди над приміткою — окремий рядок самих акордів.
    expect(layout(net.A).map(lineKind)).toEqual(["segment", "segment", "empty", "note", "segment", "note"]);
  });

  it("Enter у кінці рядка дає порожній рядок — не відрізок; дописали «/Міст» — примітка; стерли «/» — відрізок", () => {
    const { net, A } = setup(SONG);
    enter(A, 3, 22);
    expect(lineKind(layout(net.B)[2])).toBe("empty");
    type(A, 4, 0, "/Міст");
    expect(lineKind(layout(net.B)[2])).toBe("note");
    Transforms.delete(A.view, { at: { path: [4, 0], offset: 0 }, distance: 1 });
    expect(lineKind(layout(net.B)[2])).toBe("segment");
  });

  it("виділили від середини слів #0 до середини слів #1 і стерли — як у звичайному тексті", () => {
    const { net, A } = setup(SONG);
    Transforms.select(A.view, { anchor: { path: [1, 0], offset: 3 }, focus: { path: [3, 0], offset: 5 } });
    deleteSelection(A);
    expect(rows(net.B)).toEqual([{ chords: "Am F       C   G", words: "Ти світло серед ночі", dynamics: "calm" }]);
  });
});

describe("сховане не стирається («що бачу, те й правлю»)", () => {
  it("бачу лише слова: виділив від слів #0 до слів #1 і стер — схований рядок акордів цілий, рядки не склеюються", () => {
    const { net, A } = setup(SONG, WORDS);
    Transforms.select(A.view, { anchor: { path: [0, 0], offset: 3 }, focus: { path: [1, 0], offset: 5 } });
    deleteSelection(A);
    expect(doc(net.B)).toEqual(["Am F       C   G / Ти ", "F    C      G     Am / світло серед ночі"]);
  });

  it("бачу лише акорди: виділив від акордів #0 до акордів #1 і стер — слова цілі, рядки не склеюються", () => {
    const { net, A } = setup(SONG, CHORDS);
    Transforms.select(A.view, { anchor: { path: [0, 0], offset: 3 }, focus: { path: [1, 0], offset: 5 } });
    deleteSelection(A);
    expect(doc(net.B)).toEqual(["Am  / Ти святий, Господь", "C      G     Am / Твоє світло серед ночі"]);
  });
});

describe("конкурентно (A і B без мережі, потім зустрічаються)", () => {
  it("A ділить слова, B пише в хвіст слів — набране B лишається там, де він писав (у другій частині)", () => {
    const { net, A, B } = setup(SONG);
    net.unlink();
    enter(A, 1, 11);
    type(B, 1, 14, "Х"); // «Гос|Хподь»
    net.link();
    expect(doc(net.A).slice(0, 2)).toEqual(["Am F       C   G / Ти святий, ", " / ГосХподь"]);
    expect(doc(net.A)).toEqual(doc(net.B));
  });

  it("A ділить слова, B править рядок акордів над ними — акорди лишаються першій частині, правка B ціла", () => {
    const { net, A, B } = setup(SONG);
    net.unlink();
    enter(A, 1, 11);
    type(B, 0, 16, " D");
    net.link();
    expect(doc(net.A).slice(0, 2)).toEqual(["Am F       C   G D / Ти святий, ", " / Господь"]);
  });

  it("A і B одночасно тиснуть Enter в одному місці — хвіст не задвоюється, між частинами порожній рядок", () => {
    // Кожен вставив свій маркер у те саме місце; текст не копіювався.
    const { net, A, B } = setup(SONG);
    net.unlink();
    enter(A, 1, 11);
    enter(B, 1, 11);
    net.link();
    expect(doc(net.A)).toEqual(doc(net.B));
    expect(doc(net.A).map((l) => l.split(" / ")[1])).toEqual(["Ти святий, ", "", "Господь", "Твоє світло серед ночі"]);
  });

  it("A і B одночасно тиснуть Enter у різних місцях одного рядка — три рядки, нічого не задвоєно", () => {
    const { net, A, B } = setup(SONG);
    net.unlink();
    enter(A, 1, 3);
    enter(B, 1, 11);
    net.link();
    expect(doc(net.A)).toEqual(doc(net.B));
    expect(doc(net.A).map((l) => l.split(" / ")[1])).toEqual(["Ти ", "святий, ", "Господь", "Твоє світло серед ночі"]);
  });

  it("A склеює рядок акордів з рядком вище, B пише в ці акорди — набране B лишається в склеєному рядку", () => {
    const { net, A, B } = setup(SONG);
    net.unlink();
    backspace(A, 2);
    type(B, 2, 0, "Dm ");
    net.link();
    expect(doc(net.A)).toEqual(doc(net.B));
    expect(texts(net.A)[1]).toBe("w:Ти святий, ГосподьDm F    C      G     Am");
  });

  it("A і B одночасно склеюють ті самі рядки — нічого не задвоюється", () => {
    const { net, A, B } = setup(SONG);
    net.unlink();
    backspace(A, 2);
    backspace(B, 2);
    net.link();
    expect(doc(net.A)).toEqual(doc(net.B));
    expect(texts(net.A)).toEqual(["c:Am F       C   G", "w:Ти святий, ГосподьF    C      G     Am", "w:Твоє світло серед ночі"]);
  });

  it("A ділить рядок, B у цей час склеює попередній — нічого не загублено й не задвоєно", () => {
    const { net, A, B } = setup(SONG);
    net.unlink();
    enter(A, 3, 5); // «Твоє |світло серед ночі»
    backspace(B, 2);
    net.link();
    expect(doc(net.A)).toEqual(doc(net.B));
    expect(texts(net.A).slice(1)).toEqual(["w:Ти святий, ГосподьF    C      G     Am", "w:Твоє ", "w:світло серед ночі"]);
  });

  it("A видаляє рядок, B у ньому пише — рядок зникає, а набране B лишається в кінці попереднього", () => {
    const { net, B } = setup(SONG);
    net.unlink();
    change(net.A, () => removeLine(net.A, 3));
    type(B, 3, 0, "О, ");
    net.link();
    expect(doc(net.A)).toEqual(doc(net.B));
    expect(texts(net.A).slice(2)).toEqual(["w:F    C      G     AmО, "]);
  });

  it("правка слів не рухає акорди: дописали на початку — слова зʼїхали під акордами", () => {
    const { net, A } = setup(SONG);
    type(A, 1, 0, "О, ");
    expect(doc(net.B)[0]).toBe("Am F       C   G / О, Ти святий, Господь");
  });
});
