/**
 * Доріжки смуги (`SONG-100`, `SONG-129`, ADR-0022): загальна, моя, далі
 * учасники — з гурту й ті, кому адресовано примітки в пісні; особистий
 * порядок. Додані доріжки задумів («Вокалісти») більше не читаються.
 */
import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import { addNoteSpan, dynamicsLanes, layerKey, writePlanOrder } from "../model";
import { change, makePair } from "./harness";

const SEED = [
  { chords: "| C |", words: "Ти святий" },
  { chords: "| C |", words: "Господь" },
];
const MEMBERS = ["Оля", "Герман", "Андрій"];

describe("доріжки смуги", () => {
  it("загальна, моя, далі учасники гурту за абеткою", () => {
    const { A } = makePair(SEED);
    expect(dynamicsLanes(A, "Герман", MEMBERS)).toEqual([null, "Герман", "Андрій", "Оля"]);
    expect(dynamicsLanes(A, null, MEMBERS)).toEqual([null, "Андрій", "Герман", "Оля"]);
  });

  it("кому адресовано примітку в пісні — у того доріжка, навіть поза гуртом", () => {
    const { A, B } = makePair(SEED);
    change(A, () => addNoteSpan(A, { start: { ln: 0, tick: 0 }, end: { ln: 0, tick: 192 } }, { id: "n", author: "Герман", visibleFor: ["Вова"], color: "#F5C518", body: "тихо" }));
    expect(dynamicsLanes(B, "Герман", MEMBERS)).toEqual([null, "Герман", "Андрій", "Вова", "Оля"]);
  });

  it("додані доріжки задумів (до 2026-12-15) не читаються", () => {
    const { A } = makePair(SEED);
    change(A, () => {
      const lanes = A.doc.getMap<Y.Map<unknown>>("planLanes");
      lanes.set("g-abc", new Y.Map<unknown>([["name", "Вокалісти"]]));
    });
    expect(dynamicsLanes(A, "Герман", MEMBERS)).toEqual([null, "Герман", "Андрій", "Оля"]);
  });
});

describe("особистий порядок (`SONG-129`)", () => {
  it("кожен має свій; доріжки, яких у порядку ще немає, — за ним", () => {
    const { A: a, B: b } = makePair(SEED);
    change(a, () => writePlanOrder(a.doc, "Герман", ["Оля", layerKey(null)]));
    expect(dynamicsLanes(a, "Герман", MEMBERS)).toEqual(["Оля", null, "Герман", "Андрій"]);
    // Оля бачить свій порядок за замовчуванням — порядок Германа її не чіпає.
    expect(dynamicsLanes(b, "Оля", MEMBERS)).toEqual([null, "Оля", "Андрій", "Герман"]);
    // Новий адресат — за порядком, як без нього.
    change(b, () => addNoteSpan(b, { start: { ln: 0, tick: 0 }, end: { ln: 0, tick: 192 } }, { id: "n", author: "Оля", visibleFor: ["Борис"], color: "#F5C518", body: "" }));
    expect(dynamicsLanes(a, "Герман", MEMBERS)).toEqual(["Оля", null, "Герман", "Андрій", "Борис"]);
  });
});
