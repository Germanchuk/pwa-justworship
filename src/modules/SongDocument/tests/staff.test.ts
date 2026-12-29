/** Модель доріжок на нотному стані — таби (редактор для Акіма, `SONG-135`–`SONG-150`, ADR-0015–ADR-0017) і кахон (`SONG-155`–…, ADR-0018). */
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { change, makePair } from "./harness";
import {
  addLane,
  CAJON_ROWS,
  barRhythm,
  clearColumn,
  clearRange,
  clipFits,
  isQuint,
  layout,
  lineTicks,
  linesOf,
  noteShape,
  QUINT,
  readRange,
  renderCells,
  setColumnLength,
  staffBarTicks,
  staffBeatTicks,
  staffColumns,
  lengthAt,
  barRepeats,
  staffSlotForWrite,
  snapTime,
  stepLeft,
  stepRight,
  tapNote,
  timedCells,
  toggleTabEffect,
  toggleHit,
  toggleRepeat,
  writeRange,
  writeRest,
  removeLane,
  type StaffColumn,
} from "../model";
import { linePlan } from "../playback/timeline";
import { CAJON_KIT } from "../editor/staff/kits";
import { GRID_STEP, inShade, shadedParts, editedLane } from "../editor/staff/shared";

const TS = "4/4";

function withTabs(seed = [{ chords: "| C | G |", words: "Ти святий" }, { chords: "| Am |", words: "Господь" }]) {
  const net = makePair(seed);
  let lane = "";
  change(net.A, () => (lane = addLane(net.A, "tab", linesOf(net.A))));
  const line = (song = net.A, ln = 0) => layout(song)[ln].line;
  const slot = (song = net.A, ln = 0) => line(song, ln).get(lane) as Y.Map<unknown>;
  const cols = (song = net.B, ln = 0) => staffColumns("tab", slot(song, ln), TS, lineTicks(line(song, ln), TS));
  const tap = (time: number, string: number, fret: string, length: number, ln = 0) =>
    change(net.A, () => tapNote(staffSlotForWrite("tab", line(net.A, ln), lane), TS, time, string, fret, length));
  return { net, lane, line, slot, cols, tap };
}

describe("ноти табів з тривалістю", () => {
  it("лад на струну в колонку — клітинка табів, як у смузі, і тривалість під тим самим ключем", () => {
    const { tap, cols, slot, net } = withTabs();
    tap(0, 3, "10", 48); // D, перша вісімка
    tap(48, 3, "8", 48);
    expect(cols()).toEqual([
      { time: 0, length: 48, notes: [{ key: "1.1/4", line: 3, value: "10", length: 48 }] },
      { time: 48, length: 48, notes: [{ key: "1.49/4", line: 3, value: "8", length: 48 }] },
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
    expect(cols()[0].notes.map((n) => [n.line, n.value, n.length])).toEqual([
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
    change(net.A, () => setColumnLength(staffSlotForWrite("tab", line(), lane), TS, 0, 96));
    change(net.A, () => setColumnLength(staffSlotForWrite("tab", line(), lane), TS, 192, 96));
    expect(cols().map((c) => [c.time, c.length])).toEqual([
      [0, 96],
      [48, 48],
    ]);
    change(net.A, () => clearColumn(staffSlotForWrite("tab", line(), lane), TS, 0));
    expect(cols().map((c) => c.time)).toEqual([48]);
  });

  it("нота без тривалості (зі смуги) читається без неї; тривалість без ноти нічого не значить", () => {
    const { net, line, lane, cols } = withTabs();
    change(net.A, () => {
      const slot = staffSlotForWrite("tab", line(), lane);
      (slot.get("cells") as Y.Map<string>).set("1.97/1", "5");
      (slot.get("lengths") as Y.Map<number>).set("1.193/2", 96);
    });
    expect(cols()).toEqual([{ time: 96, notes: [{ key: "1.97/1", line: 0, value: "5", length: undefined }] }]);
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
    change(net.A, () => tapNote(staffSlotForWrite("tab", line(), lane), TS, 0, 0, "1", 48));
    expect(cols().map((c) => c.time)).toEqual([0]);
    change(net.A, () => tapNote(staffSlotForWrite("tab", line(net.A, 1), lane), TS, 0, 0, "1", 48));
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
  const per = staffBarTicks(TS);
  const col = (time: number, length?: number): StaffColumn => ({ time, notes: [], length });

  it("→ — на тривалість колонки під курсором, порожньо — на вибрану; не далі за наступну ноту й кінець такту", () => {
    const cols = [col(0, 96), col(48), col(288, 48)];
    expect(stepRight(cols, 0, 24, per, 768)).toBe(48); // нота 1/4, але наступна — через 1/8
    expect(stepRight(cols, 48, 24, per, 768)).toBe(72); // без тривалості — вибрана
    expect(stepRight(cols, 96, 96, per, 768)).toBe(192);
    expect(stepRight(cols, 336, 96, per, 768)).toBe(384); // кінець такту
    expect(stepRight([], 720, 96, per, 768)).toBeNull(); // за кінцем рядка
  });

  it("← — на вибрану назад, не далі за попередню ноту й початок такту; з початку такту — у попередній", () => {
    const cols = [col(0), col(48)];
    expect(stepLeft(cols, 96, 96, per)).toBe(48);
    expect(stepLeft(cols, 48, 24, per)).toBe(24);
    expect(stepLeft([], 400, 96, per)).toBe(384);
    expect(stepLeft([], 384, 96, per)).toBe(288);
    expect(stepLeft([col(300)], 384, 48, per)).toBe(336);
    expect(stepLeft([], 0, 48, per)).toBeNull();
    // Кінець рядка з неповним тактом (півтора такту): останній крок — у ньому.
    expect(stepLeft([], 576, 48, per)).toBe(528);
  });
});

describe("ритм під станом", () => {
  it("тривалість нотою: основа, з крапкою, тріоль; довільна — найближча коротша", () => {
    expect([96, 48, 24, 12, 144, 72, 32, 16, 40, 19, 20].map(noteShape)).toEqual([
      { base: 96, dotted: false, tuplet: 0 },
      { base: 48, dotted: false, tuplet: 0 },
      { base: 24, dotted: false, tuplet: 0 },
      { base: 12, dotted: false, tuplet: 0 },
      { base: 96, dotted: true, tuplet: 0 },
      { base: 48, dotted: true, tuplet: 0 },
      { base: 48, dotted: false, tuplet: 3 },
      { base: 24, dotted: false, tuplet: 3 },
      { base: 24, dotted: false, tuplet: 0 },
      { base: 24, dotted: false, tuplet: 5 },
      { base: 24, dotted: false, tuplet: 5 },
    ]);
  });

  it("нота звучить свою тривалість, але не довше, ніж до наступної; без тривалості — до наступної; ребра — по долях", () => {
    const { notes, groups } = barRhythm([{ time: 0, length: 48 }, { time: 48, length: 48 }, { time: 96, length: 96 }, { time: 192 }, { time: 216, length: 96 }], 384, staffBeatTicks(TS));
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
    expect(staffBeatTicks("6/8")).toBe(144);
    expect(barRhythm(cols, 288, 144).groups).toEqual([[0, 1, 2], [3]]);
  });
});

describe("квінтоль шістнадцятих", () => {
  const per = staffBarTicks(TS);

  it("п'ять нот на чверть: на найближчих тіках сітки, тривалості 19 і 20, разом — рівно чверть", () => {
    const steps = [0];
    for (let i = 0; i < 5; i++) steps.push(stepRight([], steps[i], QUINT, per, 768)!);
    expect(steps).toEqual([0, 19, 38, 58, 77, 96]);
    expect([0, 19, 38, 58, 77].map((t) => lengthAt(QUINT, t, per))).toEqual([19, 19, 20, 19, 19]);
    expect([19, 20].every(isQuint)).toBe(true);
    // Друга чверть — від її початку, без накопиченої похибки; назад — так само.
    expect(stepRight([], 96, QUINT, per, 768)).toBe(115);
    expect(stepLeft([], 96, QUINT, per)).toBe(77);
    expect(stepLeft([], 58, QUINT, per)).toBe(38);
  });

  it("тап по такту з квінтоллю — на ноту квінтолі ліворуч", () => {
    expect([0, 18, 19, 57, 95, 100].map((t) => snapTime(t, QUINT, 384))).toEqual([0, 0, 19, 38, 77, 96]);
    expect(snapTime(100, 48, 384)).toBe(96);
    expect(snapTime(500, 48, 384)).toBe(336);
  });

  it("під станом — одна група з п'яти шістнадцятих", () => {
    const cols = [0, 19, 38, 58, 77].map((time) => ({ time, length: lengthAt(QUINT, time, per) }));
    const { notes, groups } = barRhythm(cols, 384, staffBeatTicks(TS));
    expect(notes.map((n) => [n.tuplet, n.beams])).toEqual(Array(5).fill([5, 2]));
    expect(groups).toEqual([[0, 1, 2, 3, 4]]);
  });
});

describe("прийоми нот", () => {
  it("ставляться й знімаються вибраній ноті; слайд угору й униз — один замість другого", () => {
    const { tap, cols, net, line, lane } = withTabs();
    tap(0, 3, "7", 48);
    tap(0, 2, "5", 48);
    const fx = (effect: Parameters<typeof toggleTabEffect>[4], string = 3) =>
      change(net.A, () => toggleTabEffect(staffSlotForWrite("tab", line(), lane), TS, 0, string, effect));
    fx("vibrato");
    fx("bend");
    fx("slide-up");
    fx("slide-down");
    const effectsOn = (string: number) => cols()[0].notes.find((n) => n.line === string)?.effects;
    expect(effectsOn(3)).toEqual(["bend", "vibrato", "slide-down"]);
    expect(effectsOn(2)).toBeUndefined();
    fx("bend");
    expect(effectsOn(3)).toEqual(["vibrato", "slide-down"]);
    fx("pm", 0); // на e ноти немає — нічого
    expect(cols()[0].notes.map((n) => n.line).sort()).toEqual([2, 3]);
  });

  it("стерта нота забирає прийоми: тапом того самого ладу й DEL колонки", () => {
    const { tap, cols, slot, net, line, lane } = withTabs();
    tap(0, 3, "7", 48);
    change(net.A, () => toggleTabEffect(staffSlotForWrite("tab", line(), lane), TS, 0, 3, "pm"));
    tap(0, 3, "7", 48);
    expect((slot(net.B).get("effects") as Y.Map<string>).size).toBe(0);
    tap(0, 3, "7", 48);
    expect(cols()[0].notes[0].effects).toBeUndefined();
    change(net.A, () => toggleTabEffect(staffSlotForWrite("tab", line(), lane), TS, 0, 3, "pm"));
    change(net.A, () => clearColumn(staffSlotForWrite("tab", line(), lane), TS, 0));
    expect((slot(net.B).get("effects") as Y.Map<string>).size).toBe(0);
  });

  it("слот, створений до прийомів (без карти), отримує її з першим прийомом", () => {
    const { tap, cols, slot, net, line, lane } = withTabs();
    tap(0, 1, "8", 48);
    change(net.A, () => slot().delete("effects"));
    change(net.A, () => toggleTabEffect(staffSlotForWrite("tab", line(), lane), TS, 0, 1, "release"));
    expect(slot(net.B).get("effects")).toBeInstanceOf(Y.Map);
    expect(cols()[0].notes[0].effects).toEqual(["release"]);
  });
});

describe("повтори й дії з тактами", () => {
  it("початок і кінець повтору такту — ставляться й знімаються окремо", () => {
    const { slot, net, line, lane } = withTabs();
    const rep = (bar: number, side: "start" | "end") => change(net.A, () => toggleRepeat(staffSlotForWrite("tab", line(), lane), bar, side));
    rep(0, "start");
    rep(1, "end");
    rep(1, "start");
    expect([...barRepeats(slot(net.B)).entries()]).toEqual([
      [0, { start: true, end: false }],
      [1, { start: true, end: true }],
    ]);
    rep(0, "start");
    expect([...barRepeats(slot(net.B)).keys()]).toEqual([1]);
  });

  it("копія такту з тривалостями й прийомами вставляється в інший такт замість його нот; очищення — стирає все", () => {
    const { tap, cols, net, line, lane } = withTabs();
    tap(0, 3, "10", 48);
    tap(48, 2, "8", 96);
    change(net.A, () => toggleTabEffect(staffSlotForWrite("tab", line(), lane), TS, 48, 2, "bend"));
    tap(400, 0, "1", 24); // у другому такті — зникне під вставкою
    const clip = readRange("tab", line().get(lane), TS, 0, 384);
    expect(clip.notes).toEqual([
      { time: 0, line: 3, value: "10", length: 48, effects: undefined },
      { time: 48, line: 2, value: "8", length: 96, effects: ["bend"] },
    ]);
    change(net.A, () => writeRange(staffSlotForWrite("tab", line(), lane), TS, 384, 384, clip));
    expect(cols().map((c) => [c.time, c.notes.map((n) => [n.value, n.length, n.effects])])).toEqual([
      [0, [["10", 48, undefined]]],
      [48, [["8", 96, ["bend"]]]],
      [384, [["10", 48, undefined]]],
      [432, [["8", 96, ["bend"]]]],
    ]);
    change(net.A, () => clearRange("tab", staffSlotForWrite("tab", line(), lane), TS, 0, 384));
    expect(cols().map((c) => c.time)).toEqual([384, 432]);
  });

  it("у коротший такт — лише те, що влазить", () => {
    const { tap, cols, net, line, lane } = withTabs([{ chords: "| C | G . |", words: "x" }]);
    tap(0, 0, "3", 96);
    tap(288, 0, "5", 96);
    const clip = readRange("tab", line().get(lane), TS, 0, 384);
    change(net.A, () => writeRange(staffSlotForWrite("tab", line(), lane), TS, 384, 96, clip));
    expect(cols().map((c) => c.time)).toEqual([0, 288, 384]);
  });
});

describe("паузи", () => {
  const rest = (t: ReturnType<typeof withTabs>, time: number, length: number, ln = 0) =>
    change(t.net.A, () => writeRest(staffSlotForWrite("tab", t.line(t.net.A, ln), t.lane), TS, time, length));

  it("пауза — колонка без нот зі своєю тривалістю; смуга її не бачить", () => {
    const t = withTabs();
    t.tap(0, 3, "10", 48);
    rest(t, 48, 48);
    expect(t.cols()).toEqual([
      { time: 0, length: 48, notes: [{ key: "1.1/4", line: 3, value: "10", length: 48 }] },
      { time: 48, length: 48, notes: [], rest: true },
    ]);
    expect(timedCells("tab", t.slot(t.net.B), TS).map((c) => c.time)).toEqual([0]);
  });

  it("пауза замість нот колонки — з тривалостями й прийомами; лад у паузу — пауза геть", () => {
    const t = withTabs();
    t.tap(96, 3, "10", 48);
    t.tap(96, 1, "8", 48);
    change(t.net.A, () => toggleTabEffect(staffSlotForWrite("tab", t.line(), t.lane), TS, 96, 1, "bend"));
    rest(t, 96, 96);
    expect(t.cols()).toEqual([{ time: 96, length: 96, notes: [], rest: true }]);
    const maps = (name: string) => [...(t.slot(t.net.B).get(name) as Y.Map<unknown>).keys()];
    expect([maps("lengths"), maps("effects"), maps("rests")]).toEqual([[], [], ["1.97"]]);
    t.tap(96, 0, "3", 24);
    expect(t.cols()).toEqual([{ time: 96, length: 24, notes: [{ key: "1.97/1", line: 0, value: "3", length: 24 }] }]);
    expect(maps("rests")).toEqual([]);
  });

  it("тривалість паузи міняється, DEL стирає; ноти в тій самій колонці (одночасні правки) перемагають", () => {
    const t = withTabs();
    rest(t, 0, 48);
    change(t.net.A, () => setColumnLength(staffSlotForWrite("tab", t.line(), t.lane), TS, 0, 144));
    expect(t.cols()).toEqual([{ time: 0, length: 144, notes: [], rest: true }]);
    change(t.net.A, () => clearColumn(staffSlotForWrite("tab", t.line(), t.lane), TS, 0));
    expect(t.cols()).toEqual([]);
    rest(t, 0, 48);
    change(t.net.A, () => (t.slot().get("cells") as Y.Map<string>).set("1.1/2", "5")); // смуга, що про паузи не знає
    expect(t.cols()).toEqual([{ time: 0, notes: [{ key: "1.1/2", line: 1, value: "5", length: undefined, effects: undefined }] }]);
  });

  it("курсор → крокує паузою на її тривалість; пауза рве ребро, сама без штиля", () => {
    const t = withTabs();
    t.tap(0, 3, "10", 48);
    rest(t, 48, 48);
    t.tap(96, 3, "8", 48);
    t.tap(144, 3, "7", 48);
    expect(stepRight(t.cols(), 48, 24, 384, 768)).toBe(96);
    const { notes, groups } = barRhythm(t.cols(), 384, staffBeatTicks(TS));
    expect(notes.map((n) => [n.time, n.base, n.beams, n.rest])).toEqual([
      [0, 48, 1, false],
      [48, 48, 0, true],
      [96, 48, 1, false],
      [144, 48, 1, false],
    ]);
    expect(groups).toEqual([[0], [2, 3]]);
  });

  it("копія такту несе й паузи; у коротший такт — що влазить (`clipFits`)", () => {
    const t = withTabs();
    t.tap(0, 3, "10", 96);
    rest(t, 96, 96);
    rest(t, 288, 96);
    const clip = readRange("tab", t.line().get(t.lane), TS, 0, 384);
    expect(clip.ticks).toBe(384);
    expect(clip.rests).toEqual([
      { time: 96, length: 96 },
      { time: 288, length: 96 },
    ]);
    expect([clipFits(clip, 384), clipFits(clip, 288)]).toEqual([true, false]);
    change(t.net.A, () => writeRange(staffSlotForWrite("tab", t.line(), t.lane), TS, 384, 288, clip));
    expect(t.cols().filter((c) => c.time >= 384).map((c) => [c.time - 384, c.rest ?? false])).toEqual([
      [0, false],
      [96, true],
    ]);
    change(t.net.A, () => clearRange("tab", staffSlotForWrite("tab", t.line(), t.lane), TS, 0, 768));
    expect(t.cols()).toEqual([]);
  });

  it("слот 2.12 без `rests` — карта з'являється з першою паузою, і другий її бачить", () => {
    const t = withTabs();
    t.tap(0, 3, "10", 48);
    change(t.net.A, () => t.slot().delete("rests")); // слот, народжений до 2.13
    expect(t.slot(t.net.B).has("rests")).toBe(false);
    expect(t.cols().map((c) => c.time)).toEqual([0]);
    rest(t, 48, 48);
    expect(t.slot(t.net.B).get("rests")).toBeInstanceOf(Y.Map);
    expect(t.cols().map((c) => [c.time, c.rest ?? false])).toEqual([
      [0, false],
      [48, true],
    ]);
  });
});

describe("кахон сіткою кроків (редактор ударних)", () => {
  function withCajon() {
    const net = makePair([{ chords: "| C | G |", words: "Ти святий" }]);
    let lane = "";
    change(net.A, () => (lane = addLane(net.A, "cajon", linesOf(net.A))));
    const line = (song = net.A) => layout(song)[0].line;
    const slot = (song = net.A) => line(song).get(lane) as Y.Map<unknown>;
    const cols = (song = net.B) => staffColumns("cajon", slot(song), TS, lineTicks(line(song), TS));
    const hit = (time: number, row: number) => change(net.A, () => toggleHit("cajon", staffSlotForWrite("cajon", line(), lane), TS, time, row, GRID_STEP));
    return { net, lane, line, slot, cols, hit };
  }

  it("новий слот кахона — з тривалостями, повторами й паузами одразу, без прийомів", () => {
    const { slot } = withCajon();
    expect(["lengths", "repeats", "rests", "effects"].map((name) => slot().get(name) instanceof Y.Map)).toEqual([true, true, true, false]);
  });

  it("удар — «o» на лінії удару, як у смузі, без тривалості; той самий пад ще раз — стертий", () => {
    const { hit, cols, slot, net } = withCajon();
    hit(0, 0); // B — бас
    hit(0, 2); // H — хет
    hit(108, 1); // T — тон, на дев'ятій 1/32
    expect(cols().map((c) => [c.time, c.length, c.notes.map((n) => [n.line, n.value])])).toEqual([
      [0, undefined, [[0, "o"], [2, "o"]]],
      [108, undefined, [[1, "o"]]],
    ]);
    // Клітинка — як у смузі: «такт.тік/лінія» → «o».
    expect((slot(net.B).get("cells") as Y.Map<string>).toJSON()).toEqual({ "1.1/1": "o", "1.1/3": "o", "1.109/2": "o" });
    expect((slot(net.B).get("lengths") as Y.Map<number>).size).toBe(0);
    hit(0, 2);
    expect(cols()[0].notes.map((n) => n.line)).toEqual([0]);
  });

  it("удар не на початку клітинки (тріоль до 2.16) — у своїй клітинці: пад його стирає, а не ставить другий; пауза клітинки — геть", () => {
    const { hit, cols, line, lane, net } = withCajon();
    change(net.A, () => tapNote(staffSlotForWrite("cajon", line(), lane), TS, 32, 0, "o", 32)); // бас тріоллю на 32-му тіку — клітинка 24..36
    change(net.A, () => writeRest(staffSlotForWrite("cajon", line(), lane), TS, 48, 48));
    hit(24, 0);
    expect(cols().map((c) => [c.time, c.rest ?? false])).toEqual([[48, true]]);
    hit(48, 3); // M — том на місце паузи
    expect(cols().map((c) => [c.time, c.rest ?? false, c.notes.map((n) => n.line)])).toEqual([[48, false, [3]]]);
  });

  it("звучить кахоном: удари колонки — удари програвача", () => {
    const { hit, net } = withCajon();
    hit(0, 0);
    hit(96, 1);
    hit(96, 2);
    expect(linePlan(net.B, 0, [])!.hits.map((h) => [h.tick, h.kind === "cajon" ? h.hit : h.kind])).toEqual([
      [0, "B"],
      [96, "T"],
      [96, "H"],
    ]);
  });

  it("лінії поза набором не показуються; старий кахон однією лінією перед записом розкладається", () => {
    const { slot, cols, hit, net } = withCajon();
    change(net.A, () => (slot().get("cells") as Y.Map<string>).set("1.1/7", "o")); // сміття — сьомої лінії в кахона немає
    expect(cols().map((c) => c.time)).toEqual([]);
    change(net.A, () => (slot().get("cells") as Y.Map<string>).set("1.97", "T")); // кахон до 2026-10-22: одна лінія, значення — удар
    hit(192, 0);
    expect(cols().map((c) => [c.time, c.notes.map((n) => n.line)])).toEqual([
      [96, [1]],
      [192, [0]],
    ]);
  });

  it("рядки набору — хет, робочий, два томи, бочка; записане раніше лишається своїм ударом, другий том — на новій лінії", () => {
    // Лінії записані в піснях: переставити можна рядки набору, а не їх.
    expect(CAJON_KIT.voices.map((v) => [v.name, CAJON_ROWS[v.line]])).toEqual([
      ["Хет", "H"],
      ["Робочий", "T"],
      ["Том 1", "U"],
      ["Том 2", "M"],
      ["Бочка", "B"],
    ]);
    const { hit, net, cols } = withCajon();
    hit(0, 3);
    hit(96, 4);
    expect(cols().map((c) => [c.time, c.notes.map((n) => n.line)])).toEqual([[0, [3]], [96, [4]]]);
    expect(linePlan(net.B, 0, [])!.hits.map((h) => h.kind === "cajon" && h.hit)).toEqual(["M", "U"]);
  });

  it("копія такту кахона пам'ятає вид — вставляється в кахон", () => {
    const { hit, net, line, lane, cols } = withCajon();
    hit(0, 0);
    const clip = readRange("cajon", line().get(lane), TS, 0, 384);
    expect(clip.kind).toBe("cajon");
    change(net.A, () => writeRange(staffSlotForWrite("cajon", line(), lane), TS, 384, 384, clip));
    expect(cols().map((c) => c.time)).toEqual([0, 384]);
  });

  it("яку доріжку правити: вибрану; прибрану — першу того ж виду; не вибрано — таби", () => {
    const net = makePair([{ chords: "| C |", words: "x" }]);
    const ids: Record<string, string> = {};
    change(net.A, () => {
      ids.tab = addLane(net.A, "tab", linesOf(net.A));
      ids.c1 = addLane(net.A, "cajon", linesOf(net.A));
      ids.c2 = addLane(net.A, "cajon", linesOf(net.A));
    });
    const pick = (chosen: string | null) => {
      const { lane, kind } = editedLane(net.A.doc, chosen);
      return [kind, lane?.id];
    };
    expect(pick(ids.c2)).toEqual(["cajon", ids.c2]);
    expect(pick(null)).toEqual(["tab", ids.tab]);
    change(net.A, () => removeLane(net.A.doc, ids.c2));
    expect(pick(ids.c2)).toEqual(["cajon", ids.c1]);
    change(net.A, () => removeLane(net.A.doc, ids.c1));
    expect(pick(ids.c2)).toEqual(["cajon", undefined]);
  });
});

describe("сітка такту (`SONG-154`)", () => {
  it("тонована кожна друга доля розміру; неповний такт — до свого кінця", () => {
    expect(GRID_STEP).toBe(12);
    expect(shadedParts(384, staffBeatTicks("4/4"))).toEqual([{ from: 96, to: 192 }, { from: 288, to: 384 }]);
    expect(shadedParts(288, staffBeatTicks("3/4"))).toEqual([{ from: 96, to: 192 }]);
    expect(shadedParts(576, staffBeatTicks("12/8"))).toEqual([{ from: 144, to: 288 }, { from: 432, to: 576 }]);
    expect(shadedParts(240, 96)).toEqual([{ from: 96, to: 192 }]);
    expect(shadedParts(320, 96)).toEqual([{ from: 96, to: 192 }, { from: 288, to: 320 }]);
    expect([0, 95, 96, 191, 192, 300].map((t) => inShade(t, 96))).toEqual([false, false, true, true, false, true]);
  });
});
