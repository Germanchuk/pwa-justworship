/** Таби з тривалістю — модель редактора для Акіма (`SONG-135`–`SONG-142`, ADR-0015). */
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { change, makePair } from "./harness";
import {
  addLane,
  barRhythm,
  clearTabColumn,
  layout,
  lineTicks,
  linesOf,
  noteShape,
  renderCells,
  setTabColumnLength,
  tabBarTicks,
  tabBeatTicks,
  tabColumns,
  tabSlotForWrite,
  tabStepLeft,
  tabStepRight,
  tapTabFret,
  timedCells,
  type TabColumn,
} from "../model";

const TS = "4/4";

function withTabs(seed = [{ chords: "| C | G |", words: "Ти святий" }, { chords: "| Am |", words: "Господь" }]) {
  const net = makePair(seed);
  let lane = "";
  change(net.A, () => (lane = addLane(net.A, "tab", linesOf(net.A))));
  const line = (song = net.A, ln = 0) => layout(song)[ln].line;
  const slot = (song = net.A, ln = 0) => line(song, ln).get(lane) as Y.Map<unknown>;
  const cols = (song = net.B, ln = 0) => tabColumns(slot(song, ln), TS, lineTicks(line(song, ln), TS));
  const tap = (time: number, string: number, fret: string, length: number, ln = 0) =>
    change(net.A, () => tapTabFret(tabSlotForWrite(line(net.A, ln), lane), TS, time, string, fret, length));
  return { net, lane, line, slot, cols, tap };
}

describe("ноти табів з тривалістю", () => {
  it("лад на струну в колонку — клітинка табів, як у смузі, і тривалість під тим самим ключем", () => {
    const { tap, cols, slot, net } = withTabs();
    tap(0, 3, "10", 48); // D, перша вісімка
    tap(48, 3, "8", 48);
    expect(cols()).toEqual([
      { time: 0, length: 48, notes: [{ key: "1.1/4", string: 3, fret: "10", length: 48 }] },
      { time: 48, length: 48, notes: [{ key: "1.49/4", string: 3, fret: "8", length: 48 }] },
    ]);
    // Смуга бачить ті самі ноти — ваншотами, як завжди.
    expect(timedCells("tab", slot(net.B), TS).map((c) => [c.time, c.string, c.value])).toEqual([
      [0, 4, "10"],
      [48, 4, "8"],
    ]);
  });

  it("тривалість — одна на колонку: нова нота акорду ставить її всім нотам колонки", () => {
    const { tap, cols } = withTabs();
    tap(0, 5, "3", 96);
    tap(0, 4, "2", 48);
    expect(cols()[0].notes.map((n) => [n.string, n.fret, n.length])).toEqual([
      [4, "2", 48],
      [5, "3", 48],
    ]);
  });

  it("той самий лад на тій самій струні ще раз — нота стерта разом із тривалістю", () => {
    const { tap, cols, slot, net } = withTabs();
    tap(96, 2, "7", 48);
    tap(96, 2, "7", 48);
    expect(cols()).toEqual([]);
    expect((slot(net.B).get("lengths") as Y.Map<number>).size).toBe(0);
  });

  it("стерти колонку — усі струни; змінити тривалість колонки — усім нотам, порожньої — нічого", () => {
    const { tap, cols, net, line, lane } = withTabs();
    tap(0, 0, "0", 48);
    tap(0, 1, "1", 48);
    tap(48, 0, "3", 48);
    change(net.A, () => setTabColumnLength(tabSlotForWrite(line(), lane), TS, 0, 96));
    change(net.A, () => setTabColumnLength(tabSlotForWrite(line(), lane), TS, 192, 96));
    expect(cols().map((c) => [c.time, c.length])).toEqual([
      [0, 96],
      [48, 48],
    ]);
    change(net.A, () => clearTabColumn(tabSlotForWrite(line(), lane), TS, 0));
    expect(cols().map((c) => c.time)).toEqual([48]);
  });

  it("нота без тривалості (зі смуги) читається без неї; тривалість без ноти нічого не значить", () => {
    const { net, line, lane, cols } = withTabs();
    change(net.A, () => {
      const slot = tabSlotForWrite(line(), lane);
      (slot.get("cells") as Y.Map<string>).set("1.97/1", "5");
      (slot.get("lengths") as Y.Map<number>).set("1.193/2", 96);
    });
    expect(cols()).toEqual([{ time: 96, notes: [{ key: "1.97/1", string: 0, fret: "5", length: undefined }] }]);
  });

  it("за кінцем рядка ноти сховані, а не стерті; другий такт — ключ «2.x»", () => {
    const { tap, cols, slot, net } = withTabs();
    tap(384 + 96, 0, "12", 96);
    expect(cols()[0].notes[0].key).toBe("2.97/1");
    expect(cols(net.B, 1)).toEqual([]);
    // Рядок 1 — один такт: записане на другому сховане.
    change(net.A, () => (slot(net.A, 1).get("cells") as Y.Map<string>).set("2.1/1", "3"));
    expect(cols(net.B, 1)).toEqual([]);
    expect((slot(net.B, 1).get("cells") as Y.Map<string>).get("2.1/1")).toBe("3");
  });

  it("слот без лінії (рядок народився разом із доріжкою) і на старій сітці — готується до запису", () => {
    const { net, lane, line, cols } = withTabs();
    change(net.A, () => {
      line().delete(lane);
      const old = new Y.Map<unknown>();
      line(net.A, 1).set(lane, old);
      old.set("cells", new Y.Map([["1.2/1", "5"]]));
      old.set("grid", 8); // вісімки, до 2026-10-22
    });
    change(net.A, () => tapTabFret(tabSlotForWrite(line(), lane), TS, 0, 0, "1", 48));
    expect(cols().map((c) => c.time)).toEqual([0]);
    change(net.A, () => tapTabFret(tabSlotForWrite(line(net.A, 1), lane), TS, 0, 0, "1", 48));
    expect(cols(net.B, 1).map((c) => c.time)).toEqual([0, 48]);
  });

  it("текст табів (буфер, смуга) не змінився: тривалість у ньому не видно", () => {
    const { tap, slot, net } = withTabs([{ chords: "| C |", words: "x" }]);
    tap(0, 0, "3", 96);
    const cells = slot(net.B).get("cells") as Y.Map<string>;
    const scale = { cells: 8, tick: 48, ticks: 384, grid: 384 };
    expect(renderCells("tab", cells.entries(), 1, scale)[0]).toBe("e|3-------|");
  });
});

describe("курсор", () => {
  const per = tabBarTicks(TS);
  const col = (time: number, length?: number): TabColumn => ({ time, notes: [], length });

  it("→ — на тривалість колонки під курсором, порожньо — на вибрану; не далі за наступну ноту й кінець такту", () => {
    const cols = [col(0, 96), col(48), col(288, 48)];
    expect(tabStepRight(cols, 0, 24, per, 768)).toBe(48); // нота 1/4, але наступна — через 1/8
    expect(tabStepRight(cols, 48, 24, per, 768)).toBe(72); // без тривалості — вибрана
    expect(tabStepRight(cols, 96, 96, per, 768)).toBe(192);
    expect(tabStepRight(cols, 336, 96, per, 768)).toBe(384); // кінець такту
    expect(tabStepRight([], 720, 96, per, 768)).toBeNull(); // за кінцем рядка
  });

  it("← — на вибрану назад, не далі за попередню ноту й початок такту; з початку такту — у попередній", () => {
    const cols = [col(0), col(48)];
    expect(tabStepLeft(cols, 96, 96, per)).toBe(48);
    expect(tabStepLeft(cols, 48, 24, per)).toBe(24);
    expect(tabStepLeft([], 400, 96, per)).toBe(384);
    expect(tabStepLeft([], 384, 96, per)).toBe(288);
    expect(tabStepLeft([col(300)], 384, 48, per)).toBe(336);
    expect(tabStepLeft([], 0, 48, per)).toBeNull();
    // Кінець рядка з неповним тактом (півтора такту): останній крок — у ньому.
    expect(tabStepLeft([], 576, 48, per)).toBe(528);
  });
});

describe("ритм під станом", () => {
  it("тривалість нотою: основа, з крапкою, тріоль; довільна — найближча коротша", () => {
    expect([96, 48, 24, 12, 144, 72, 32, 16, 40].map(noteShape)).toEqual([
      { base: 96, dotted: false, triplet: false },
      { base: 48, dotted: false, triplet: false },
      { base: 24, dotted: false, triplet: false },
      { base: 12, dotted: false, triplet: false },
      { base: 96, dotted: true, triplet: false },
      { base: 48, dotted: true, triplet: false },
      { base: 48, dotted: false, triplet: true },
      { base: 24, dotted: false, triplet: true },
      { base: 24, dotted: false, triplet: false },
    ]);
  });

  it("нота звучить свою тривалість, але не довше, ніж до наступної; без тривалості — до наступної; ребра — по долях", () => {
    const { notes, groups } = barRhythm([{ time: 0, length: 48 }, { time: 48, length: 48 }, { time: 96, length: 96 }, { time: 192 }, { time: 216, length: 96 }], 384, tabBeatTicks(TS));
    expect(notes.map((n) => [n.shown, n.beams])).toEqual([
      [48, 1],
      [48, 1],
      [96, 0],
      [24, 2],
      [96, 0],
    ]);
    expect(groups).toEqual([[0, 1], [3]]);
  });

  it("6/8 — ребро на три вісімки", () => {
    const cols = [0, 48, 96, 144].map((time) => ({ time, length: 48 }));
    expect(tabBeatTicks("6/8")).toBe(144);
    expect(barRhythm(cols, 288, 144).groups).toEqual([[0, 1, 2], [3]]);
  });
});
