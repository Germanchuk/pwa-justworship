/**
 * Доріжки пісні (ADR-0008): список доріжок, слот на головному маркері рядка
 * пісні, порядок. У вертикальному редакторі додані доріжки не правляться
 * (ADR-0013) — лише їдуть разом зі своїм рядком.
 */
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { change, makePair } from "./harness";
import { ALL, at, rows, setup, texts } from "./testKit";
import {
  addLane,
  addNote,
  allLanes,
  cellsOf,
  ensureSlots,
  insertPlainText,
  laneText,
  layout,
  lineKind,
  linesOf,
  missingSlots,
  moveLane,
  removeLane,
  resolveNotes,
  restoreLane,
  songLanes,
  splitLine,
} from "../model";

const SEED = [
  { words: "Ти святий, Господь", chords: "Am F" },
  { words: "Твоє світло", chords: "C G" },
];
const ids = (lanes: { id: string }[]) => lanes.map((l) => l.id);

describe("список доріжок", () => {
  it("пісня без списку — акорди над словами; так і перенесені пісні", () => {
    const net = makePair(SEED);
    expect(songLanes(net.A.doc).map((l) => [l.id, l.kind])).toEqual([
      ["chords", "chords"],
      ["words", "words"],
    ]);
    expect(net.A.doc.getMap("lanes").size).toBe(0);
  });

  it("додана доріжка — над акордами, зі слотом у кожному рядку; дві доріжки табів — дві різні", () => {
    const net = makePair(SEED);
    let t1 = "";
    let t2 = "";
    change(net.A, () => {
      t1 = addLane(net.A, "tab", linesOf(net.A));
      t2 = addLane(net.A, "tab", linesOf(net.A));
    });
    expect(ids(songLanes(net.B.doc))).toEqual([t1, t2, "chords", "words"]);
    expect(songLanes(net.B.doc).map((l) => l.name)).toEqual(["Таби", "Таби 2", "Акорди", "Слова"]);
    linesOf(net.B).forEach((line) => {
      expect(cellsOf(line, t1)?.size).toBe(0);
      expect(cellsOf(line, t2)?.size).toBe(0);
    });
  });

  it("доріжка незнайомого виду (з новішої версії) — пропущена, а запис її цілий (`SONG-188`)", () => {
    const net = makePair(SEED);
    change(net.A, () => {
      const rec = new Y.Map<unknown>();
      Object.entries({ kind: "theremin", name: "Терменвокс", order: 1 }).forEach(([key, value]) => rec.set(key, value));
      net.A.doc.getMap("lanes").set("l-new", rec);
    });
    const before = net.B.doc.getMap("lanes").toJSON();
    expect(ids(allLanes(net.B.doc))).toEqual(["chords", "words"]);
    // Лікар слотів і Enter нічого в неї не пишуть; свої доріжки додаються й переставляються далі.
    expect(missingSlots(net.B, linesOf(net.B))).toEqual([]);
    let tab = "";
    change(net.B, () => splitLine(net.B, { line: 1, offset: 3 }));
    change(net.B, () => (tab = addLane(net.B, "tab", linesOf(net.B))));
    change(net.B, () => moveLane(net.B.doc, tab, 2));
    expect(ids(songLanes(net.B.doc))).toEqual(["chords", "words", tab]);
    expect(linesOf(net.B).some((line) => line.has("l-new"))).toBe(false);
    expect(net.A.doc.getMap("lanes").toJSON()).toMatchObject(before);
  });

  it("Enter — новий рядок зі слотами всіх доріжок", () => {
    const net = makePair(SEED);
    let id = "";
    change(net.A, () => (id = addLane(net.A, "cajon", linesOf(net.A))));
    change(net.A, () => splitLine(net.A, { line: 1, offset: 3 }));
    expect(layout(net.B).map((l) => l.words)).toEqual(["Ти ", "святий, Господь", "Твоє світло"]);
    expect(linesOf(net.B).every((line) => cellsOf(line, id) !== undefined)).toBe(true);
  });

  it("доріжку додали, поки інший тиснув Enter, — новий рядок без слота дописується, обоє сходяться", () => {
    const net = makePair(SEED);
    net.unlink();
    let id = "";
    change(net.A, () => (id = addLane(net.A, "blocks", linesOf(net.A))));
    change(net.B, () => splitLine(net.B, { line: 3, offset: 4 }));
    net.link();
    const missing = missingSlots(net.A, linesOf(net.A));
    expect(missing.map(({ lane }) => lane.id)).toEqual([id]);
    change(net.A, () => ensureSlots(net.A, linesOf(net.A)));
    expect(missingSlots(net.B, linesOf(net.B))).toEqual([]);
    expect(linesOf(net.B).every((line) => cellsOf(line, id) !== undefined)).toBe(true);
  });

  it("перетягується будь-яка доріжка, і слова з акордами — порядок спільний", () => {
    const net = makePair(SEED);
    let tab = "";
    let cajon = "";
    change(net.A, () => {
      tab = addLane(net.A, "tab", linesOf(net.A));
      cajon = addLane(net.A, "cajon", linesOf(net.A));
    });
    expect(ids(songLanes(net.B.doc))).toEqual([tab, cajon, "chords", "words"]); // без запису — слова й акорди внизу
    change(net.A, () => moveLane(net.A.doc, cajon, 0));
    expect(ids(songLanes(net.B.doc))).toEqual([cajon, tab, "chords", "words"]);
    change(net.B, () => moveLane(net.B.doc, "words", 0));
    expect(ids(songLanes(net.A.doc))).toEqual(["words", cajon, tab, "chords"]);
    change(net.A, () => moveLane(net.A.doc, "chords", 1));
    expect(ids(songLanes(net.B.doc))).toEqual(["words", "chords", cajon, tab]);
    change(net.B, () => moveLane(net.B.doc, cajon, 9)); // далі за кінець — найнижча
    expect(ids(songLanes(net.A.doc))).toEqual(["words", "chords", tab, cajon]);
  });

  it("нова доріжка стає одразу над акордами, де б вони не стояли", () => {
    const net = makePair(SEED);
    let tab = "";
    change(net.A, () => (tab = addLane(net.A, "tab", linesOf(net.A))));
    change(net.A, () => moveLane(net.A.doc, "words", 0));
    let cajon = "";
    change(net.A, () => (cajon = addLane(net.A, "cajon", linesOf(net.A))));
    expect(ids(songLanes(net.B.doc))).toEqual(["words", tab, cajon, "chords"]);
  });

  it("прибрана доріжка зникає зі списку, вміст лишається; її можна повернути; слова й акорди — ні", () => {
    const net = makePair(SEED);
    let id = "";
    change(net.A, () => (id = addLane(net.A, "tab", linesOf(net.A))));
    change(net.A, () => cellsOf(linesOf(net.A)[0], id)!.set("1.1/1", "3"));
    change(net.A, () => removeLane(net.A.doc, id));
    expect(ids(songLanes(net.B.doc))).toEqual(["chords", "words"]);
    expect(ids(allLanes(net.B.doc))).toEqual([id, "chords", "words"]);
    expect(cellsOf(linesOf(net.B)[0], id)!.get("1.1/1")).toBe("3");
    change(net.B, () => restoreLane(net.B.doc, id));
    expect(ids(songLanes(net.A.doc))).toEqual([id, "chords", "words"]);
    expect(() => removeLane(net.A.doc, "words")).toThrow();
  });

  it("рядок із клітинками — відрізок, навіть без слів і акордів", () => {
    const net = makePair([{ words: "" }]);
    let id = "";
    change(net.A, () => (id = addLane(net.A, "cajon", linesOf(net.A))));
    expect(lineKind(layout(net.A)[0])).toBe("empty");
    change(net.A, () => cellsOf(linesOf(net.A)[0], id)!.set("1.1", "B"));
    expect(lineKind(layout(net.B)[0])).toBe("segment");
  });
});

describe("вставка — лише текст (ADR-0013)", () => {
  it("рядок акордів над словами — один рядок пісні; доріжки пісні вставки не міняють", () => {
    const net = makePair([{ words: "" }]);
    change(net.A, () => addLane(net.A, "tab", linesOf(net.A)));
    change(net.A, () => insertPlainText(net.A, { line: 0, offset: 0 }, "Am  F\nТи святий\nГосподь"));
    expect(layout(net.B).map((l) => [l.chords, l.words])).toEqual([
      ["Am  F", "Ти святий"],
      ["", "Господь"],
    ]);
    expect(missingSlots(net.B, linesOf(net.B))).toEqual([]);
  });
});

describe("Enter на початку рядка тексту — рядок їде вниз", () => {
  const SONG = [
    { words: "Ти святий", chords: "Am F", dynamics: "loud" as const },
    { words: "Господь", chords: "C G" },
  ];
  /** Пісня з табами й вигуками в першому рядку і приміткою на його акордах. */
  const dressed = () => {
    const ctx = setup(SONG, ALL, ALL);
    const { net } = ctx;
    let tab = "";
    let vocals = "";
    change(net.A, () => {
      tab = addLane(net.A, "tab", linesOf(net.A));
      vocals = addLane(net.A, "text", linesOf(net.A));
    });
    const moved = linesOf(net.A)[0];
    change(net.A, () => {
      cellsOf(moved, tab)!.set("1.1/6", "3");
      laneText(moved, vocals)!.insert(0, "Ей!");
      addNote(net.A, 0, "chords", 0, 2, { id: "n", author: "Оля", visibleFor: ["Оля"], color: "#F5C518", body: "тихо" });
    });
    return { ...ctx, tab, vocals };
  };

  it("на початку акордів — над рядком порожній; таби, вигуки, примітка й динаміка лишаються з рядком", () => {
    const { net, A, tab, vocals } = dressed();
    at(A, 0, 0);
    A.view.insertBreak();
    expect(texts(net.B)).toEqual(["e:", "c:Am F", "w:Ти святий", "c:C G", "w:Господь"]);
    expect(cellsOf(linesOf(net.B)[1], tab)!.get("1.1/6")).toBe("3");
    expect(laneText(linesOf(net.B)[1], vocals)!.toString()).toBe("Ей!");
    expect(resolveNotes(net.B, null, () => true).map((n) => `${n.lane}@${n.line}`)).toEqual(["chords@1"]);
    expect(rows(net.B).map((r) => r.dynamics)).toEqual([null, "loud", null]);
    expect(A.view.selection?.anchor).toEqual({ path: [1, 0], offset: 0 });
  });

  it("на початку слів під акордами — між ними порожній рядок: акорди стають окремим рядком, доріжки лишаються зі словами", () => {
    const { net, A, tab } = dressed();
    at(A, 1, 0);
    A.view.insertBreak();
    expect(texts(net.B)).toEqual(["c:Am F", "e:", "w:Ти святий", "c:C G", "w:Господь"]);
    expect(layout(net.B).map((l) => [l.chords, l.words])).toEqual([
      ["Am F", ""],
      ["", ""],
      ["", "Ти святий"],
      ["C G", "Господь"],
    ]);
    expect(cellsOf(linesOf(net.B)[2], tab)!.get("1.1/6")).toBe("3");
  });

  it("поки один тисне Enter на початку акордів, інший пише в них — набране лишається з рядком", () => {
    const { net, A, B } = setup(SONG, ALL, ALL);
    net.unlink();
    at(A, 0, 0);
    A.view.insertBreak();
    at(B, 0, 4);
    B.view.insertText(" C");
    net.link();
    expect(texts(net.A)).toEqual(["e:", "c:Am F C", "w:Ти святий", "c:C G", "w:Господь"]);
  });
});

describe("Backspace під порожнім рядком — рядок піднімається цілком", () => {
  const withTab = (seed: { words: string; chords?: string }[]) => {
    const ctx = setup(seed, ALL, ALL);
    let tab = "";
    change(ctx.net.A, () => (tab = addLane(ctx.net.A, "tab", linesOf(ctx.net.A))));
    change(ctx.net.A, () => cellsOf(linesOf(ctx.net.A)[seed.length - 1], tab)!.set("1.1/6", "3"));
    return { ...ctx, tab };
  };

  it("посеред пісні: Enter на початку і одразу Backspace — той самий рядок, таби на місці", () => {
    const { net, A, tab } = withTab([{ words: "Алилуя" }, { words: "Ти святий", chords: "Am F" }]);
    const line = linesOf(net.A)[1];
    at(A, 1, 0);
    A.view.insertBreak();
    A.view.deleteBackward("character");
    expect(linesOf(net.A)[1]).toBe(line);
    expect(cellsOf(linesOf(net.B)[1], tab)!.toJSON()).toEqual({ "1.1/6": "3" });
    expect(texts(net.B)).toEqual(["w:Алилуя", "c:Am F", "w:Ти святий"]);
  });

  it("перший рядок не прибирається — склеювання, але вміст той самий", () => {
    const { net, A, tab } = withTab([{ words: "Ти святий", chords: "Am F" }]);
    at(A, 0, 0);
    A.view.insertBreak();
    A.view.deleteBackward("character");
    expect(linesOf(net.B)).toHaveLength(1);
    expect(cellsOf(linesOf(net.B)[0], tab)!.toJSON()).toEqual({ "1.1/6": "3" });
    expect(texts(net.B)).toEqual(["c:Am F", "w:Ти святий"]);
  });
});
