/**
 * Історія правок пісні (`COLLAB-9`, `COLLAB-11`, `COLLAB-12`): одна на пісню для
 * обох редакторів, лише власні правки, особисте — поза нею; клавіші.
 */
import { describe, expect, it } from "vitest";
import { Editor } from "slate";
import {
  addLane,
  addPlan,
  addPlanLane,
  linesOf,
  plansMap,
  readCapo,
  readMeta,
  readPlanLanes,
  redo,
  removePlan,
  songLanes,
  textLines,
  undo,
  undoable,
  undoGroup,
  updatePlan,
  writeCapo,
  writeMeta,
} from "../model";
import { historyKey } from "../editor/useUndoKeys";
import { makePair } from "./harness";
import { at, doc, setup, tick } from "./testKit";

const SEED = [{ chords: "Am F", words: "Ти святий" }, { words: "Господь" }];
const START = { ln: 0, tick: 0 };
const END = { ln: 1, tick: 0 };

describe("історія правок пісні", () => {
  it("кожна правка — окремий крок, навіть зроблені поспіль", () => {
    const { A } = makePair(SEED);
    undoable(A, () => writeMeta(A.doc, { bpm: 70 }));
    undoable(A, () => writeMeta(A.doc, { bpm: 80 }));
    undo(A);
    expect(readMeta(A.doc).bpm).toBe(70);
    undo(A);
    expect(readMeta(A.doc).bpm).toBe(0);
    redo(A);
    expect(readMeta(A.doc).bpm).toBe(70);
  });

  it("друк у полі — пачкою: один крок", () => {
    const { A } = makePair(SEED);
    for (const name of ["Т", "Ти", "Ти с", "Ти святий"]) undoable(A, () => writeMeta(A.doc, { name }), { merge: true });
    undo(A);
    expect(readMeta(A.doc).name).toBe("");
  });

  it("жест — один крок, хоч би скільки тривав", async () => {
    const { A } = makePair(SEED);
    undoable(A, () => writeMeta(A.doc, { bpm: 70 }));
    const end = undoGroup(A);
    undoable(A, () => writeMeta(A.doc, { name: "Ти святий" }), { merge: true });
    await new Promise((r) => setTimeout(r, 600)); // довше, ніж зливається друк
    undoable(A, () => writeMeta(A.doc, { key: "D" }), { merge: true });
    end();
    undoable(A, () => writeMeta(A.doc, { bpm: 90 }));
    undo(A);
    expect(readMeta(A.doc)).toMatchObject({ bpm: 70, name: "Ти святий", key: "D" });
    undo(A);
    expect(readMeta(A.doc)).toMatchObject({ bpm: 70, name: "", key: "C" });
  });

  it("доріжки, доріжки задумів, задуми й шапка — в історії; капо (особисте) — ні", () => {
    const { A } = makePair(SEED);
    undoable(A, () => addLane(A, "tab", linesOf(A)));
    undoable(A, () => addPlanLane(A.doc, "Вокалісти", "Оля"));
    undoable(A, () => addPlan(A, null, START, END, "Оля", "loud", "тихо"));
    undoable(A, () => writeCapo(A.doc, "Оля", { fret: 2 }));
    undo(A); // капо — не крок: скасовується задум
    expect(readCapo(A.doc, "Оля").fret).toBe(2);
    expect(plansMap(A.doc).size).toBe(0);
    undo(A);
    expect(readPlanLanes(A.doc)).toHaveLength(0);
    undo(A);
    expect(songLanes(A.doc).map((l) => l.kind)).not.toContain("tab");
  });

  it("лише власні правки: правка сусіда й лагодження лишаються", () => {
    const { A, B } = makePair(SEED);
    undoable(A, () => writeMeta(A.doc, { bpm: 70 }));
    undoable(B, () => writeMeta(B.doc, { name: "Пісня" }));
    A.doc.transact(() => writeMeta(A.doc, { key: "D" }), "heal");
    undo(A);
    expect(readMeta(A.doc)).toMatchObject({ bpm: 0, name: "Пісня", key: "D" });
    expect(readMeta(B.doc)).toMatchObject({ bpm: 0, name: "Пісня", key: "D" });
  });

  it("задум, поставлений і покинутий порожнім, кроку не лишає: undo скасовує те, що було перед ним", () => {
    const { A } = makePair(SEED);
    undoable(A, () => writeMeta(A.doc, { bpm: 70 }));
    let id = "";
    undoable(A, () => (id = addPlan(A, null, START, END, "Оля")));
    A.doc.transact(() => removePlan(A.doc, id)); // порожній зникає сам, поза історією
    undo(A);
    expect(plansMap(A.doc).size).toBe(0);
    expect(readMeta(A.doc).bpm).toBe(0);
  });

  it("стер текст задуму до порожнього — задум зник; undo повертає його з текстом", () => {
    const { A } = makePair(SEED);
    let id = "";
    undoable(A, () => (id = addPlan(A, null, START, END, "Оля", null, "тихо")));
    undoable(A, () => updatePlan(A.doc, id, { body: "" }), { merge: true });
    A.doc.transact(() => removePlan(A.doc, id));
    undo(A);
    expect(plansMap(A.doc).get(id)?.body).toBe("тихо");
  });
});

describe("історія спільна для обох редакторів", () => {
  it("правка поза видимим (смуга, шапка) — у тій самій історії, що й друк", async () => {
    const { net, A } = setup(SEED);
    at(A, 1, 0);
    Editor.insertText(A.view, "О ");
    await tick();
    undoable(net.A, () => writeMeta(net.A.doc, { bpm: 90 }));
    const view = A.view as unknown as { undo: () => void };
    view.undo();
    expect(readMeta(net.A.doc).bpm).toBe(0);
    expect(textLines(net.A)[1].text).toBe("О Ти святий");
    view.undo();
    expect(textLines(net.A)[1].text).toBe("Ти святий");
  });

  it("вертикальний редактор закрили (смуга замість нього) — історія лишилась", async () => {
    const { net, A } = setup(SEED);
    at(A, 1, 0);
    Editor.insertText(A.view, "О ");
    await tick();
    A.destroy();
    undo(net.A);
    expect(doc(net.A)[0]).toBe("Am F / Ти святий");
    redo(net.A);
    expect(doc(net.A)[0]).toBe("Am F / О Ти святий");
  });
});

describe("клавіші історії", () => {
  type Mods = Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }>;
  const key = (code: string, mods: Mods = {}) => historyKey({ code, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

  it("Ctrl чи ⌘ + Z — скасувати; з Shift — повернути; Ctrl+Y — повернути", () => {
    expect(key("KeyZ", { ctrlKey: true })).toBe("undo");
    expect(key("KeyZ", { metaKey: true })).toBe("undo");
    expect(key("KeyZ", { ctrlKey: true, shiftKey: true })).toBe("redo");
    expect(key("KeyZ", { metaKey: true, shiftKey: true })).toBe("redo");
    expect(key("KeyY", { ctrlKey: true })).toBe("redo");
  });

  it("решта — ні: Z без модифікатора, з Alt, ⌘Y, інші літери", () => {
    expect(key("KeyZ")).toBeNull();
    expect(key("KeyZ", { shiftKey: true })).toBeNull();
    expect(key("KeyZ", { ctrlKey: true, altKey: true })).toBeNull();
    expect(key("KeyY", { metaKey: true })).toBeNull();
    expect(key("KeyX", { ctrlKey: true })).toBeNull();
  });
});
