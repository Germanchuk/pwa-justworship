import { describe, expect, it } from "vitest";
import {
  addLane,
  alignSheet,
  addNoteText,
  addPlan,
  chordAt,
  deleteRange,
  hasSungTime,
  insertText,
  layout,
  linesOf,
  mergeLine,
  missingSlots,
  nearGrid,
  nextGrid,
  placeTaps,
  readMeta,
  redo,
  removeVocalExtra,
  replaceIn,
  resetSungTime,
  resolveNotes,
  resolvePlans,
  setVocalNote,
  shiftVocals,
  songBars,
  songTick,
  splitLine,
  splitVocalStep,
  staffColumns,
  staffSlotForWrite,
  sungLines,
  tapNote,
  tappedVocal,
  toggleBorder,
  tonicNote,
  undo,
  undoable,
  untimedLines,
  textLines,
  vocalEdit,
  vocalLines,
  vocalStepsOf,
  withoutPads,
  writeMeta,
  type LineInit,
  type Song,
  type VocalChange,
  type VocalStep,
} from "../model";
import { pieceKey, tapTick, vocalBars } from "../editor/vocal/bars";
import { inWindow, KEYS, noteColor, pitchWindow, rowsOf } from "../editor/vocal/pitch";
import { barAtTick, barsPlan, nearBeat } from "../editor/staff/bars";
import { transposeSong } from "../editor/header/transposeSong";
import { joinedAt, takePlan, vocalPlan } from "../playback/timeline";
import { makePair, change } from "./harness";

const TS = "4/4";
/** `_` лише рівняє склади під акорди (`SONG-177`); слова діляться самі (`SONG-190`). */
const SEED: LineInit[] = [
  { chords: "|  Am  . . . | F . . . |", words: "Не_бе_са" },
  { words: "без тактів" },
  { chords: "| C | G |", words: "Ти най_ве_лич_ні_ший, Гос_подь" },
];

function vocal(seed = SEED) {
  const net = makePair(seed);
  let id = "";
  undoable(net.A, () => void (id = addLane(net.A, "vocal", linesOf(net.A))));
  const at = (song: Song) => vocalStepsOf(song.doc, id)!;
  const lines = (song: Song = net.A) => vocalLines(at(song));
  const show = (ln: number, song: Song = net.A) => lines(song)[ln].map((s) => `${s.text || "~"}@${s.from}-${s.to}${s.midi === null ? "" : `:${s.midi}`}`);
  const edit = (fn: (steps: ReturnType<typeof at>) => void) => undoable(net.A, () => fn(at(net.A)));
  /** Рядки тексту Аркуша; `sheet(tl, text)` — переписати рядок, як руками. */
  const sheet = (tl?: number, text = "") => {
    if (tl !== undefined) undoable(net.A, () => replaceIn(net.A, tl, text));
    return textLines(net.A).map((t) => t.text);
  };
  return { ...net, id, at, lines, show, edit, sheet };
}

describe("вокал: час з аркуша (SONG-182)", () => {
  it("склади — під своїми акордами, на сітці й за зростанням", () => {
    const v = vocal();
    // «Небеса» стоїть під «| Am .» — перша доля й початок другої.
    expect(v.show(0)).toEqual(["Не@0-48", "бе@48-96", "са@96-480"]);
    const wide = v.lines()[2];
    expect(wide.map((s) => s.text)).toEqual(["Ти", "най", "ве", "лич", "ні", "ший", "Гос", "подь"]);
    expect(wide.map((s) => s.from)).toEqual([0, 192, 384, 432, 528, 576, 624, 720]); // «ве» — перший склад під «G»
    wide.forEach((s, i) => {
      expect(s.from % 24).toBe(0);
      expect(s.to).toBe(Math.min(wide[i + 1]?.from ?? 768, s.from + 384));
    });
  });

  it("слова ширші за акорди: праворуч від останнього — під останнім, решта — під своїми", () => {
    const v = vocal([{ chords: "|Gm  F|Eb|", words: " Є І_м'я, що рушить гори" }, { chords: "| A . . . | D . . . |", words: "Слава, честь і велич Тобі, наш Господь" }]);
    const under = (ln: number, name: (t: number) => string) => v.lines()[ln].map((s) => `${s.text}:${name(s.from)}`);
    expect(under(0, (t) => (t < 192 ? "Gm" : t < 384 ? "F" : "Eb"))).toEqual(["Є:Gm", "Ім:Gm", "'я:Eb", "що:Eb", "ру:Eb", "шить:Eb", "го:Eb", "ри:Eb"]);
    // Крапки останнього акорду місця не міряють: склади розходяться на весь його час, а не тиснуться на останній долі.
    expect(v.lines()[1].filter((s) => s.from >= 384).map((s) => s.from)).toEqual([408, 432, 456, 528, 552, 600, 672, 720]);
  });

  it("рядок без тактів кроків не має — їх рахує підказка", () => {
    const v = vocal();
    expect(v.lines()[1]).toEqual([]);
    expect(untimedLines(v.A, TS)).toBe(1);
  });

  it("`___` в аркуші зсуває склад", () => {
    const v = vocal([{ chords: "| Am . . . | F . . . |", words: "Не________бе_са" }]);
    expect(v.lines()[0][1]).toMatchObject({ text: "бе", from: 336 }); // стовпчик 10 — між останньою крапкою такту й «F»
  });

  it("склад рівно під акордом починається з ним", () => {
    const v = vocal([{ chords: "| Am . . . | F . . . |", words: "Не_бе________са" }]);
    expect(v.lines()[0][2]).toMatchObject({ text: "са", from: 384 }); // стовпчик 13 — «F»
  });

  it("багато складів у короткому такті влазять у рядок", () => {
    const v = vocal([{ chords: "| C |", words: "а о у е и і а о у е и і а о у е и і а о у е и і а о у е и і а о у е и і а о у е и і" }]);
    const steps = v.lines()[0];
    steps.forEach((s) => expect(s.to).toBeGreaterThan(s.from));
    expect(steps[steps.length - 1].to).toBe(384);
  });
});

type Vocal = ReturnType<typeof vocal>;
/** Тік пісні, з якого починається її рядок `ln`. */
const startOf = (song: Song, ln: number) => songBars(song, TS).slice(0, ln).reduce((sum, b) => sum + b.ticks, 0);
/** Рядок складів у часі пісні: де починається сам рядок, правка могла змінити (`SONG-197`). */
const inSong = (v: Vocal, line: readonly VocalStep[], ln: number) => line.map((s) => ({ ...s, ln: 0, from: s.from + startOf(v.A, ln), to: s.to + startOf(v.A, ln) }));
/** Змінити крок `i`; яким рядок показали до запису, таким він і став. `false` — міняти нічого. */
function edited(v: Vocal, i: number, change: (step: VocalStep) => VocalChange, ln = 0) {
  const step = v.lines()[ln][i];
  const shown = vocalEdit(v.at(v.A), step, change(step))?.line;
  const want = shown && inSong(v, shown, ln);
  v.edit((s) => vocalEdit(s, step, change(step))?.write());
  if (!want) return false;
  const at = v.lines().findIndex((l) => l.some((s) => s.key === step.key));
  expect(inSong(v, v.lines()[at], at)).toEqual(want);
  return true;
}
/** Кнопки «раніше», «пізніше» й «коротше», «довше». */
const move = (v: Vocal, i: number, grid: number, dir: 1 | -1, ln = 0) => edited(v, i, (s) => ({ from: nextGrid(v.A, ln, s.from, grid, dir) }), ln);
const stretch = (v: Vocal, i: number, grid: number, dir: 1 | -1, ln = 0) => edited(v, i, (s) => ({ to: nextGrid(v.A, ln, s.to, grid, dir) }), ln);

describe("вокал: правка кроку (SONG-183, SONG-184)", () => {

  it("«пізніше» рухає і склад, і рядок після нього; «раніше» — назад усе разом", () => {
    const v = vocal();
    move(v, 1, 48, 1);
    expect(v.show(0)).toEqual(["Не@0-96", "бе@96-144", "са@144-528"]);
    move(v, 1, 48, -1);
    expect(v.show(0)).toEqual(["Не@0-48", "бе@48-96", "са@96-480"]);
    // Раніше — доки попередньому лишається 1/32; перед першим місця немає.
    move(v, 1, 48, -1);
    expect(v.show(0)).toEqual(["Не@0-12", "бе@12-60", "са@60-444"]);
    move(v, 0, 48, -1);
    expect(v.show(0)[0]).toBe("Не@0-12");
  });

  it("«довше» відсуває рядок далі, «коротше» лишає паузу — її наступний рух і займе", () => {
    const v = vocal();
    stretch(v, 0, 48, 1);
    expect(v.show(0)).toEqual(["Не@0-96", "бе@96-144", "са@144-528"]);
    stretch(v, 1, 24, -1);
    expect(v.show(0)).toEqual(["Не@0-96", "бе@96-120", "са@144-528"]);
    stretch(v, 0, 24, 1); // пауза 24 після «бе» поглинула весь рух
    expect(v.show(0)).toEqual(["Не@0-120", "бе@120-144", "са@144-528"]);
    stretch(v, 0, 24, 1);
    expect(v.show(0)).toEqual(["Не@0-144", "бе@144-168", "са@168-552"]);
  });

  it("місце скінчилось — далі рядок стоїть, а склад рухається у своїй довжині; сусідні рядки — ні", () => {
    const v = vocal([SEED[0], { chords: "| C . . . | G . . . |", words: "Господь" }]);
    const next = v.show(1);
    for (let i = 0; i < 7; i++) move(v, 1, 96, 1);
    expect(v.show(0)).toEqual(["Не@0-384", "бе@672-720", "са@720-768"]);
    move(v, 1, 96, 1); // місця лишилось 36 з 96
    expect(v.show(0).slice(1)).toEqual(["бе@744-756", "са@756-768"]);
    move(v, 1, 96, 1);
    stretch(v, 1, 96, 1);
    expect(v.show(0).slice(1)).toEqual(["бе@744-756", "са@756-768"]);
    expect(v.show(1)).toEqual(next);
  });

  it("рух рядка — один крок скасування, у другого учасника — те саме", () => {
    const v = vocal();
    move(v, 0, 96, 1);
    // Точної долі вступу в Аркуші не видно (`SONG-200`): акорд так само над першим складом. F — рівно між Am і краєм «са»: вона найближча.
    expect(v.sheet().slice(0, 2)).toEqual(["|Am |F|", " Небеса"]);
    expect(v.show(0)).toEqual(["Не@96-144", "бе@144-192", "са@192-576"]);
    expect(v.show(0, v.B)).toEqual(v.show(0));
    undo(v.A);
    expect(v.show(0)).toEqual(["Не@0-48", "бе@48-96", "са@96-480"]);
  });

  it("«скинути час» лишає той, що видно в Аркуші", () => {
    const v = vocal();
    move(v, 2, 48, 1);
    expect(v.show(0)[2]).toBe("са@144-528");
    expect(hasSungTime(v.A, 0)).toBe(true);
    undoable(v.A, () => resetSungTime(v.A, 0));
    expect(hasSungTime(v.A, 0)).toBe(false);
    expect(v.show(0)[2]).toBe("са@240-624"); // «Небеса» — рівно під `|Am`
  });

  it("довжина останнього складу — сама не довша за цілу, далі — «довше», до кінця рядка", () => {
    const v = vocal();
    stretch(v, 2, 48, -1);
    expect(v.show(0)[2]).toBe("са@96-432");
    stretch(v, 2, 48, 1);
    expect(v.show(0)[2]).toBe("са@96-480");
    expect(v.A.doc.getMap<{ len?: number }>("vocal").get(v.lines()[0][2].key)?.len).toBeUndefined();
    for (let i = 0; i < 5; i++) stretch(v, 2, 96, 1);
    expect(v.show(0)[2]).toBe("са@96-768");
  });

  it("розспів — ще нота того самого складу, теж ділиться; прибрали — склад тягнеться, як був", () => {
    const v = vocal();
    const split = () => v.edit((s) => void splitVocalStep(s, v.lines()[0][2]));
    v.edit((s) => setVocalNote(s, v.lines()[0][2], 60));
    split();
    expect(v.show(0).slice(2)).toEqual(["са@96-288:60", "~@288-480:60"]);
    split();
    expect(v.show(0).slice(2)).toEqual(["са@96-192:60", "~@192-288:60", "~@288-480:60"]);
    v.lines()[0].filter((s) => s.extra).forEach((x) => v.edit((s) => removeVocalExtra(s, x.key)));
    expect(v.show(0)[2]).toBe("са@96-480:60");
  });

  it("розспів рухається лише в межах свого складу, а зі складом — весь", () => {
    const v = vocal();
    v.edit((s) => void splitVocalStep(s, v.lines()[0][2]));
    move(v, 3, 96, 1);
    expect(v.show(0).slice(2)).toEqual(["са@96-384", "~@384-480"]);
    stretch(v, 2, 48, -1); // коротше перша нота — раніше починається друга
    expect(v.show(0).slice(2)).toEqual(["са@96-336", "~@336-480"]);
    for (let i = 0; i < 3; i++) move(v, 3, 96, 1);
    expect(v.show(0).slice(2)).toEqual(["са@96-468", "~@468-480"]);
    stretch(v, 3, 96, 1); // остання нота тягне кінець складу
    expect(v.show(0).slice(2)).toEqual(["са@96-468", "~@468-576"]);
    move(v, 2, 48, 1);
    expect(v.show(0).slice(1)).toEqual(["бе@48-144", "са@144-516", "~@516-624"]);
  });
});

describe("вокал: крок мишею (SONG-196)", () => {
  it("одразу на кілька поділок — те саме, що стільки ж разів кнопкою", () => {
    const [mouse, keys] = [vocal(), vocal()];
    edited(mouse, 1, () => ({ from: 192 }));
    for (let i = 0; i < 3; i++) move(keys, 1, 48, 1);
    expect(mouse.show(0)).toEqual(["Не@0-192", "бе@192-240", "са@240-624"]);
    expect(keys.show(0)).toEqual(mouse.show(0));
    edited(mouse, 0, () => ({ to: 48 }));
    for (let i = 0; i < 3; i++) stretch(keys, 0, 48, -1);
    edited(mouse, 1, () => ({ from: 96 })); // пауза перед складом вужчає, рядок після нього — слідом
    for (let i = 0; i < 2; i++) move(keys, 1, 48, -1);
    expect(mouse.show(0)).toEqual(["Не@0-48", "бе@96-144", "са@144-528"]);
    expect(keys.show(0)).toEqual(mouse.show(0));
  });

  it("повернули на місце чи далі нікуди — міняти нічого", () => {
    const v = vocal();
    v.edit((s) => setVocalNote(s, v.lines()[0][1], 60));
    expect(edited(v, 1, ({ from }) => ({ from }))).toBe(false);
    expect(edited(v, 1, ({ to }) => ({ to }))).toBe(false);
    expect(edited(v, 1, () => ({ midi: 60 }))).toBe(false);
    expect(edited(v, 0, () => ({ from: -500 }))).toBe(false);
    edited(v, 2, () => ({ from: 5000 }));
    expect(v.show(0)[2]).toBe("са@756-768");
    expect(edited(v, 2, () => ({ from: 5000 }))).toBe(false);
  });

  it("нота міняє лише ноту, розспів лишається у своєму складі; кожна правка — один крок скасування", () => {
    const v = vocal();
    v.edit((s) => void splitVocalStep(s, v.lines()[0][2]));
    const before = v.show(0);
    edited(v, 3, () => ({ midi: 67 }));
    expect(v.show(0)).toEqual(["Не@0-48", "бе@48-96", "са@96-288", "~@288-480:67"]);
    edited(v, 3, () => ({ from: 0 }));
    expect(v.show(0, v.B)).toEqual(["Не@0-48", "бе@48-96", "са@96-108", "~@108-480:67"]);
    edited(v, 2, () => ({ to: 240 }));
    expect(v.show(0).slice(2)).toEqual(["са@96-240", "~@240-480:67"]);
    for (let i = 0; i < 3; i++) undo(v.A);
    expect(v.show(0)).toEqual(before);
  });

  it("час прилипає до найближчої поділки чи до місця, звідки рушили", () => {
    const { A } = vocal();
    expect([10, 13, 35, 37].map((tick) => nearGrid(A, 0, tick, 24, 0))).toEqual([0, 24, 24, 48]);
    expect([50, 53, 60, 66].map((tick) => nearGrid(A, 0, tick, 24, 56))).toEqual([48, 56, 56, 72]);
  });

  it("сітку рахують від риски такту, а не від початку рядка (SONG-180)", () => {
    // Другий рядок починається з останньої 1/8 такту: риска — на його 48-му тіку.
    const { A } = vocal([{ chords: "| C . . . . . .", words: "Не_бе_са" }, { chords: ". | F . . . |", words: "Ти най_ве_лич_ні_ший" }]);
    const walk = (tick: number, grid: number, dir: 1 | -1, n: number) => Array.from({ length: n }, () => (tick = nextGrid(A, 1, tick, grid, dir)));
    expect(walk(0, 96, 1, 4)).toEqual([48, 144, 240, 336]);
    expect(walk(144, 96, -1, 3)).toEqual([48, -48, -144]); // до початку рядка — той самий такт у рядку перед ним
    expect([10, 100, -90].map((tick) => nearGrid(A, 1, tick, 96, 1000))).toEqual([48, 144, -48]);
  });

  it("такт, не кратний крокові: остання поділка — риска, а далі — від неї", () => {
    const { A } = vocal([{ chords: "| C . . . | F . . . |", words: "Не_бе_са" }]);
    undoable(A, () => A.doc.getMap("meta").set("timeSignature", "7/8"));
    let tick = 0;
    expect(Array.from({ length: 5 }, () => (tick = nextGrid(A, 0, tick, 96, 1)))).toEqual([96, 192, 288, 336, 432]);
    expect([nextGrid(A, 0, 432, 96, -1), nextGrid(A, 0, 336, 96, -1)]).toEqual([336, 288]);
    expect([300, 320].map((t) => nearGrid(A, 0, t, 96, 1000))).toEqual([288, 336]);
  });

  it("вікно висот: усі ноти з місцем над і під ними, не менше октави, у межах клавіатури", () => {
    for (let lo = KEYS.lo; lo <= KEYS.hi; lo++) {
      for (let hi = lo; hi <= KEYS.hi; hi++) {
        const range = pitchWindow([hi, lo], 60);
        expect(rowsOf(range)).toBeGreaterThanOrEqual(13);
        expect([range.lo >= KEYS.lo, range.hi <= KEYS.hi]).toEqual([true, true]);
        expect([range.lo < lo || lo === KEYS.lo, range.hi > hi || hi === KEYS.hi]).toEqual([true, true]);
        // Вищий вигляд — ті самі ноти й рядки з запасом, а зайвих рядків за клавіатурою не буває.
        const tall = pitchWindow([hi, lo], 60, 27);
        expect(rowsOf(tall)).toBe(Math.max(27, rowsOf(range)));
        expect([tall.lo <= range.lo || tall.hi === KEYS.hi, tall.lo <= lo && tall.hi >= hi, tall.lo >= KEYS.lo && tall.hi <= KEYS.hi]).toEqual([true, true, true]);
      }
    }
    expect(rowsOf(pitchWindow([], 60, 99))).toBe(KEYS.hi - KEYS.lo + 1);
    // Нот ще немає — навколо тоніки.
    const empty = pitchWindow([], 66);
    expect([rowsOf(empty), empty.lo < 66 && empty.hi > 66]).toEqual([13, true]);
    const range = pitchWindow([60, 71], 60);
    expect([0, 65, 127].map((midi) => inWindow(midi, range))).toEqual([range.lo, 65, range.hi]);
  });

  it("колір ноти — свій у кожної з дванадцяти, однаковий в усіх октавах", () => {
    const octave = Array.from({ length: 12 }, (_, i) => noteColor(60 + i));
    expect(new Set(octave).size).toBe(12);
    expect(octave).toEqual(Array.from({ length: 12 }, (_, i) => noteColor(36 + i)));
    expect(octave).not.toContain(noteColor(null)); // ноти ще не вибрали — сірий
  });
});

describe("вокал: нота тримається за склад (SONG-187, ADR-0027)", () => {
  const noted = () => {
    const v = vocal();
    v.edit((s) => v.lines()[0].forEach((x, i) => setVocalNote(s, x, 60 + i)));
    return v;
  };
  const notes = (v: ReturnType<typeof noted>, song: Song = v.A) => v.lines(song).flat().filter((s) => s.midi !== null).map((s) => `${s.text}:${s.midi}`);

  it("дописане поруч нот не зсуває, у другого учасника — те саме", () => {
    const v = noted();
    change(v.B, () => v.B.text.insert(layout(v.B)[0].at + 1, "О "));
    expect(notes(v)).toEqual(["Не:60", "бе:61", "са:62"]);
    expect(notes(v, v.B)).toEqual(notes(v));
  });

  it("слово поділили на склади — нота лишилась на першому; об'єднали й поділили знову — у кожного своя (SONG-187)", () => {
    const v = noted();
    const cut = (at: number) => undoable(v.A, () => void toggleBorder(v.A, 0, at));
    cut(3);
    expect(notes(v)).toEqual(["Небе:60", "са:62"]);
    cut(6);
    expect(notes(v)).toEqual(["Небеса:60"]);
    cut(4); // «Не_б|е_са» — нота «бе» на своїй голосній
    expect(notes(v)).toEqual(["Неб:60", "еса:61"]);
    [1, 2, 3].forEach(() => undo(v.A));
    expect(notes(v)).toEqual(["Не:60", "бе:61", "са:62"]);
  });

  it("слову дали ноту — його склади закріплено, один крок скасування", () => {
    const v = vocal([{ chords: "| C |", words: "Ти" }]);
    const marked = () => (v.A.text.toDelta() as { attributes?: { syl?: string } }[]).some((d) => d.attributes?.syl);
    expect(marked()).toBe(false);
    v.edit((s) => setVocalNote(s, v.lines()[0][0], 60));
    expect(marked()).toBe(true);
    expect(sungLines(v.B)[0].steps[0].key).toBe(v.lines()[0][0].key);
    undo(v.A);
    expect(marked()).toBe(false);
    expect(notes(v)).toEqual([]);
  });

  it("Enter і склеювання нот не гублять", () => {
    const v = noted();
    change(v.A, () => void splitLine(v.A, { line: 1, offset: 2 }));
    change(v.A, () => void mergeLine(v.A, 2));
    expect(notes(v)).toEqual(["Не:60", "бе:61", "са:62"]);
  });

  it("стертий склад забирає ноту, скасування повертає", () => {
    const v = noted();
    undoable(v.A, () => v.A.text.delete(layout(v.A)[0].at + 4, 3));
    expect(notes(v)).toEqual(["Не:60", "са:62"]);
    undo(v.A);
    expect(notes(v)).toEqual(["Не:60", "бе:61", "са:62"]);
    expect(notes(v, v.B)).toEqual(notes(v));
    redo(v.A);
    expect(notes(v, v.B)).toEqual(["Не:60", "са:62"]);
    undo(v.A);
    expect(notes(v, v.B)).toEqual(["Не:60", "бе:61", "са:62"]);
    // Після повернення склад правиться далі тим самим записом.
    v.edit((s) => setVocalNote(s, v.lines()[0][1], 70));
    expect(notes(v)[1]).toBe("бе:70");
  });

  it("нова нота — один крок скасування", () => {
    const v = noted();
    v.edit((s) => setVocalNote(s, v.lines()[0][0], 72));
    undo(v.A);
    expect(notes(v)[0]).toBe("Не:60");
  });

  it("транспонування зсуває ноти всіх голосів", () => {
    const v = noted();
    change(v.A, () => shiftVocals(v.A, -3));
    expect(notes(v)).toEqual(["Не:57", "бе:58", "са:59"]);
  });
});

describe("вокал: доріжка", () => {
  it("слотів у рядках не має й лікувати нічого", () => {
    const v = vocal();
    expect(missingSlots(v.A, linesOf(v.A))).toEqual([]);
    linesOf(v.A).forEach((line) => expect(line.has(v.id)).toBe(false));
  });

  it("час складів один на всі голоси, ноти й розспіви — у кожного свої (SONG-186)", () => {
    const v = vocal();
    v.edit((s) => setVocalNote(s, v.lines()[0][2], 60));
    v.edit((s) => void splitVocalStep(s, v.lines()[0][2]));
    let second = "";
    undoable(v.A, () => (second = addLane(v.A, "vocal", linesOf(v.A))));
    const other = () => vocalLines(vocalStepsOf(v.A.doc, second)!)[0];
    expect(other().map((s) => [s.from, s.midi])).toEqual([[0, null], [48, null], [96, null], [288, null]]);
    move(v, 1, 48, 1);
    expect(other().map((s) => s.from)).toEqual(v.lines()[0].map((s) => s.from));
    undoable(v.A, () => removeVocalExtra(vocalStepsOf(v.A.doc, second)!, other()[3].key));
    undoable(v.A, () => vocalEdit(vocalStepsOf(v.A.doc, second)!, other()[2], { from: 192 })?.write());
    expect(other()).toHaveLength(3);
    expect(v.show(0).slice(2)).toEqual(["са@192-384:60", "~@384-576:60"]);
  });
});

describe("вокал: програвання (PLAY-68)", () => {
  it("ноти складів — голосом, акорди рядка — тихо; склад без ноти — стуком, `H` звучить як `B`", () => {
    const v = vocal([{ chords: "|  Am  . . . | H/D# . . . |", words: "Не_бе_са" }]);
    v.edit((s) => {
      setVocalNote(s, v.lines()[0][0], 69);
      setVocalNote(s, v.lines()[0][2], 71);
    });
    expect(vocalPlan(v.A, v.id, 0)).toEqual({
      length: 768,
      hits: [
        { tick: 0, lane: "chords", kind: "chord", name: "Am", length: 384 },
        { tick: 0, lane: v.id, kind: "voice", midi: 69, length: 48, key: v.lines()[0][0].key },
        { tick: 48, lane: v.id, kind: "voice", midi: null, length: 48, key: v.lines()[0][1].key },
        { tick: 96, lane: v.id, kind: "voice", midi: 71, length: 384, key: v.lines()[0][2].key },
        { tick: 384, lane: "chords", kind: "chord", name: "B/D#", length: 384 },
      ],
      beats: [0, 96, 192, 288, 384, 480, 576, 672],
    });
  });

  it("метроном — у долі від риски такту, і в рядку, що починається посеред нього (PLAY-71)", () => {
    const v = vocal([{ chords: "| C .", words: "Ти" }, { chords: ". . | G |", words: "Ми" }]);
    expect([0, 1].map((ln) => vocalPlan(v.A, v.id, ln)!.beats)).toEqual([[0, 96], [0, 96, 192, 288, 384, 480]]);
    // Розріз між долями: перша доля другого рядка — не з його початку.
    const cut = vocal([{ chords: "| C . . . .", words: "Ти" }, { chords: ". . . | G |", words: "Ми" }]);
    expect([0, 1].map((ln) => vocalPlan(cut.A, cut.id, ln)!.beats)).toEqual([[0, 96, 192], [48, 144, 240, 336, 432]]);
    // У 6/8 BPM рахує вісімки — у них і клік.
    const six = vocal([{ chords: "| G |", words: "О" }]);
    undoable(six.A, () => writeMeta(six.A.doc, { timeSignature: "6/8" }));
    expect(vocalPlan(six.A, six.id, 0)!.beats).toEqual([0, 48, 96, 144, 192, 240]);
  });

  it("такт іде в наступний рядок: акорд звучить крізь розрив цілим, а не береться вдруге (PLAY-68)", () => {
    const v = vocal([{ chords: "| C .", words: "Ти" }, { chords: ". . | G |", words: "Ми" }]);
    const chords = (ln: number) => vocalPlan(v.A, v.id, ln)!.hits.filter((h) => h.kind === "chord");
    expect(chords(0)).toMatchObject([{ tick: 0, name: "C", length: 384 }]);
    expect(chords(1)).toMatchObject([{ tick: 0, name: "C", length: 192, tail: true }, { tick: 192, name: "G", length: 384 }]);
    expect([...chords(0), chords(1)[1]].some((h) => "tail" in h)).toBe(false);
  });

  it("старт посеред акорду й складу: обоє звучать від нього, а не мовчать до наступних; стук не повторюється (PLAY-72)", () => {
    const v = vocal([{ chords: "| Am | F |", words: "О" }]);
    const knocks = joinedAt(vocalPlan(v.A, v.id, 0)!, 192).hits.filter((h) => h.kind === "voice");
    expect(knocks.map((h) => [h.midi, h.tick])).toEqual([[null, 0]]);
    v.edit((s) => setVocalNote(s, v.lines()[0][0], 64));
    const plan = vocalPlan(v.A, v.id, 0)!;
    const from = (tick: number) => joinedAt(plan, tick).hits.filter((h) => h.tick >= tick).map((h) => [h.kind, h.tick, "length" in h && h.length]);
    expect(joinedAt(plan, 0)).toEqual(plan);
    expect(from(192)).toEqual([["chord", 192, 192], ["voice", 192, 192], ["chord", 384, 384]]);
    expect(from(384)).toEqual([["chord", 384, 384]]);
  });

  it("склад без ноти відстукує; нота — і тоніка теж — стає його, а час лишається (SONG-201)", () => {
    expect(["C", "D", "Fsharp", "G", "Asharp", "B"].map(tonicNote)).toEqual([60, 62, 66, 55, 58, 59]);
    const v = vocal();
    const heard = () => vocalPlan(v.A, v.id, 0)!.hits.flatMap((h) => (h.kind === "voice" ? [h.midi] : []));
    expect(heard()).toEqual([null, null, null]);
    // Ритм правлять і без нот, а нота його вже не міняє.
    move(v, 1, 48, 1);
    const rhythm = v.lines()[0].map((s) => [s.from, s.to]);
    v.edit((s) => setVocalNote(s, v.lines()[0][1], tonicNote(readMeta(v.A.doc).key)));
    expect([heard(), v.lines()[0].map((s) => [s.from, s.to])]).toEqual([[null, 60, null], rhythm]);
  });

  it("рядок без слів грає акорди, без тактів — не грає", () => {
    const v = vocal([{ chords: "| C |" }, { words: "" }, { words: "слова" }]);
    const last = v.lines().length - 1;
    expect(vocalPlan(v.A, v.id, 0)!.hits).toHaveLength(1);
    expect([sungLines(v.A)[last].steps.length, vocalPlan(v.A, v.id, last)]).toEqual([2, null]);
  });
});

describe("вокал: такти редактора (SONG-180)", () => {
  it("склад через риску — у двох тактах; назва частини — над її першим тактом", () => {
    const v = vocal([{ words: "/Куплет" }, { chords: "| Am | F |", words: "О" }]);
    const step = v.lines()[1][0];
    stretch(v, 0, 192, 1, 1);
    const bars = vocalBars(v.A, v.lines(), TS, step.key).map((b) => b.view);
    expect(bars.map((b) => [b.label, b.section])).toEqual([["1", "Куплет"], ["2", null]]);
    expect(bars.map((b) => b.syllables.map(({ text, from, to, past, whole, ends, picked }) => ({ text, from, to, past, whole, ends, picked })))).toEqual([
      [{ text: "О", from: 0, to: 384, past: 0, whole: 576, ends: false, picked: true }],
      [{ text: "О", from: 0, to: 192, past: 384, whole: 576, ends: true, picked: true }],
    ]);
  });

  it("такт крізь кінець рядка — один: склади обох рядків на своїх місцях (ADR-0026)", () => {
    const v = vocal([{ chords: "| C . ", words: "Ти" }, { chords: ". G |", words: "Ми" }]);
    const bars = vocalBars(v.A, v.lines(), TS, null);
    expect(bars).toHaveLength(1);
    expect(bars[0].view.chords).toEqual([{ name: "C", from: 0 }, { name: "G", from: 288 }]);
    expect(bars[0].view.syllables.map(({ text, from, to }) => [text, from, to])).toEqual([["Ти", 0, 192], ["Ми", 192, 384]]);
  });

  it("червона лінія стає на найближчу долю — від риски такту, не далі останньої долі пісні (PLAY-72)", () => {
    const v = vocal([{ chords: "| C . ", words: "Ти" }, { chords: ". G | F |", words: "Ми" }]);
    const bars = vocalBars(v.A, v.lines(), TS, null);
    expect(bars.map((b) => b.view.ticks)).toEqual([384, 384]);
    expect([0, 47, 49, 200, 340].map((t) => nearBeat(bars, 0, t, 96))).toEqual([0, 0, 96, 192, 384]);
    expect([10, 100, 380].map((t) => nearBeat(bars, 1, t, 96))).toEqual([384, 480, 672]);
    expect([0, 288, 384, 480, 768].map((at) => barAtTick(bars, at))).toEqual([{ i: 0, time: 0 }, { i: 0, time: 288 }, { i: 1, time: 0 }, { i: 1, time: 96 }, null]);
  });

  it("▶ від лінії посеред такту — і в такті з двох рядків; правка складів лінії не зсуває (PLAY-72)", () => {
    const v = vocal([{ chords: "| C . ", words: "Ти" }, { chords: ". G | F |", words: "Ми" }]);
    const spans = (at: number) => {
      const bars = vocalBars(v.A, v.lines(), TS, null);
      const spot = barAtTick(bars, at)!;
      return barsPlan(bars, { at: spot.i, time: spot.time, selected: [], first: () => null }).toEnd();
    };
    expect(spans(96)).toEqual([{ line: 0, from: 96, to: 192 }, { line: 1, from: 0, to: 192 }, { line: 1, from: 192, to: 576 }]);
    expect(spans(288)).toEqual([{ line: 1, from: 96, to: 192 }, { line: 1, from: 192, to: 576 }]);
    // Перший склад другого рядка пізніше — акорди перед ним пішли в перший рядок, а мить пісні та сама.
    move(v, 0, 96, 1, 1);
    expect(spans(288)[0]).toEqual({ line: 1, from: 0, to: 96 });
  });
});

describe("Аркуш ↔ вокал — коло (SONG-18, SONG-192, ADR-0028)", () => {
  const LONG: LineInit[] = [{ chords: "| G | G |", words: "Погляд здійми, бо вже йде наш Цар" }];
  const at = (v: Vocal, text: string, ln = 0) => v.lines()[ln].findIndex((s) => s.text === text);

  it("склад зсунули — акорди розсунулись над своїми складами, один крок скасування", () => {
    const v = vocal(LONG);
    // «здійми» стояло під другим акордом; раніше на вісімку — «здій» уже під першим.
    move(v, at(v, "здій"), 48, -1);
    expect(v.lines()[0].slice(2, 5).map((s) => s.from)).toEqual([336, 384, 480]);
    expect(v.sheet()).toEqual(["|G         |G|", " Погляд здійми, бо вже йде наш Цар"]);
    expect(textLines(v.B).map((t) => t.text)).toEqual(v.sheet());
    expect(v.show(0, v.B)).toEqual(v.show(0));
    undo(v.A);
    expect(v.sheet()).toEqual([LONG[0].chords, LONG[0].words]);
    expect(hasSungTime(v.A, 0)).toBe(false);
  });

  it("акорди над складом не влазять — слово розтягує `_`, між словами — пробіли", () => {
    const v = vocal([{ chords: "| C D C  G/B |  Em |", words: "Співають Небеса" }, { chords: "| C . . G/B |", words: "О - Цар" }]);
    move(v, at(v, "са"), 96, 1);
    expect(v.sheet().slice(0, 2)).toEqual(["|C  D C   G/B|Em|", " Співають Небеса"]);
    [1, 2].forEach(() => move(v, at(v, "Цар", 1), 96, 1, 1));
    expect(v.sheet().slice(2)).toEqual(["|C.. G/B|", " О - Цар"]);
    move(v, at(v, "Цар", 1), 96, -1, 1);
    expect(v.sheet()[3]).toBe(" О - Цар");
    const w = vocal([{ chords: "| D/F# G/B D/F# | C |", words: "Осанна" }]);
    move(w, 2, 96, 1);
    move(w, 2, 96, 1);
    expect(w.sheet()[1]).toMatch(/^ О_*сан_+на$/);
  });

  it("у межах свого акорду час міняється, а узгоджений Аркуш стоїть; решта рядків — як набрано", () => {
    const v = vocal([{ chords: ". . . |" }, { chords: "| C . . " }, { words: "а" }, { chords: "D/F#|G  Am  G   D/F#|Em|Em..", words: "Од___не по__над у____се" }]);
    const ln = v.lines().findIndex((l) => l.some((s) => s.text === "над"));
    move(v, at(v, "над", ln), 24, 1, ln);
    expect(v.lines()[ln][at(v, "над", ln)].from % 48).toBe(24);
    const once = v.sheet();
    // Такт на межі — спільний з рядком вище, тож стискається й там.
    expect(once).toEqual([". . . |", "|C..", " а", "D/F#|G  Am G   D/F#|Em|Em..", "Од___не по_над у____се"]);
    move(v, at(v, "над", ln), 24, 1, ln);
    expect(v.sheet()).toEqual(once);
  });

  it("літера, дописана в слові, точного часу не збиває; склад під іншим акордом бере час з Аркуша, повернули — знову точний", () => {
    const v = vocal(LONG);
    move(v, at(v, "вже"), 24, 1);
    const exact = v.show(0);
    const [chords, words] = v.sheet();
    v.sheet(1, words.replace("Цар", "Царр"));
    expect(v.show(0).map((s) => s.split("@")[1])).toEqual(exact.map((s) => s.split("@")[1]));
    // «здійми» — під другий акорд, руками.
    v.sheet(1, words);
    const wide = words.replace("здійми,", "здій" + "_".repeat(8) + "ми,");
    v.sheet(1, wide);
    expect(v.lines()[0][at(v, "ми")].from).toBeGreaterThanOrEqual(384);
    v.sheet(1, words);
    expect(v.show(0)).toEqual(exact);
    expect(v.sheet()).toEqual([chords, words]);
  });

  it("акорд перенесли над інший склад — час іде за Аркушем", () => {
    const v = vocal(LONG);
    move(v, at(v, "бо"), 48, 1);
    v.sheet(0, "| G              | G          |");
    expect(v.lines()[0][at(v, "бо")].from).toBeLessThan(384);
    expect(v.lines()[0][at(v, "йде")].from).toBeGreaterThan(384);
  });

  it("рядка без тактів не чіпає ніщо", () => {
    const v = vocal([{ chords: "G      D", words: "Довільно  написані слова" }, ...LONG]);
    move(v, 3, 48, 1, 1);
    expect(v.sheet().slice(0, 2)).toEqual(["G      D", "Довільно  написані слова"]);
    expect(v.lines()[0]).toEqual([]);
  });

  it("транспонували — склади під своїми акордами, час той самий", () => {
    const v = vocal([{ chords: "| A . D . | E . A . | D |", words: "Ти мій Бог, Ти мій Цар, Ти мій Спас" }]);
    move(v, 1, 48, 1);
    const times = v.show(0);
    undoable(v.A, () => transposeSong(v.A, "A", "Asharp"));
    expect(v.sheet()[0]).toContain("Eb");
    expect(v.show(0)).toEqual(times);
  });

  it("без акордів вирівнювання зайве — `_`, відступ і зайві пробіли (DISP-13)", () => {
    expect(withoutPads("   Він -   Ца__рю")).toBe("Він - Царю");
    expect(withoutPads("Він -   Царю", 3, 7)).toBe(" - ");
    expect(withoutPads("Він мій")).toBe("Він мій");
  });
});

describe("партія відкрита до правок Аркуша (SONG-195, ADR-0029)", () => {
  const SONG: LineInit[] = [{ chords: "| C . . . | G . . . |", words: "Боже        мій, прийди" }];
  /** Партія з власним ритмом: «мій» — на вісімку далі, усі склади з нотами. Аркуш узгоджено: `|C   |G|` над « Боже мій, прийди». */
  const noted = (seed = SONG) => {
    const v = vocal(seed);
    v.edit((s) => v.lines()[0].forEach((x, i) => setVocalNote(s, x, 60 + i)));
    move(v, v.lines()[0].findIndex((s) => s.text === "мій"), 48, 1);
    return v;
  };
  type V = ReturnType<typeof vocal>;
  const type = (v: V, tl: number, offset: number, text: string) => undoable(v.A, () => void insertText(v.A, { line: tl, offset }, text));
  const cut = (v: V, tl: number, from: number, to: number) => undoable(v.A, () => void deleteRange(v.A, { line: tl, offset: from }, { line: tl, offset: to }));
  const starts = (v: V, ln = 0) => v.lines()[ln].map((s) => `${s.text}@${s.from}${s.midi === null ? "" : `:${s.midi}`}`);
  /** Те саме з місцем не в рядку, а в пісні. */
  const shifted = (list: string[], by: number) => list.map((s) => s.replace(/@(\d+)/, (_, t) => `@${Number(t) + by}`));

  it("такт на початку, посередині чи стертий — решта рядка їде з ним, ритм і ноти ті самі", () => {
    const v = noted();
    const was = starts(v);
    expect(was).toEqual(["Бо@0:60", "же@48:61", "мій@432:62", "прий@612:63", "ди@756:64"]);
    // Такт і слова під ним — на початок рядка.
    type(v, 0, 1, "F         |");
    type(v, 1, 1, "О, Господь, ");
    expect(starts(v).slice(-5)).toEqual(shifted(was, 384));
    expect(starts(v).slice(0, 3).map((s) => s.split("@")[0])).toEqual(["О", "Гос", "подь"]);
    expect(starts(v, 0)).toEqual(v.lines(v.B)[0].map((s) => `${s.text}@${s.from}${s.midi === null ? "" : `:${s.midi}`}`));
    undo(v.A);
    undo(v.A);
    expect(starts(v)).toEqual(was);
    // Такт між двома: перший стоїть, другий їде.
    type(v, 0, 6, "F  |");
    type(v, 1, 6, "    ");
    expect(starts(v)).toEqual([...was.slice(0, 2), ...shifted(was.slice(2), 384)]);
    cut(v, 1, 6, 10);
    cut(v, 0, 6, 10);
    expect(starts(v)).toEqual(was);
  });

  it("дописане слово стає між сусідами, їхнього часу не зсуває й нот не бере; стерли — як було", () => {
    const v = noted();
    const was = starts(v);
    type(v, 0, 2, "    ");
    type(v, 1, 6, "наш ");
    const now = starts(v);
    expect(now.filter((s) => s.includes(":"))).toEqual(was);
    const added = v.lines()[0].find((s) => s.text === "наш")!;
    expect(added.midi).toBeNull();
    expect(added.from).toBeGreaterThan(96);
    expect(added.to).toBeLessThanOrEqual(432);
    cut(v, 1, 6, 10);
    cut(v, 0, 2, 6);
    expect(starts(v)).toEqual(was);
  });

  it("слово стерли — решта звучить, де й звучала", () => {
    const v = noted();
    const was = starts(v);
    v.sheet(1, "            мій, прийди");
    expect(starts(v)).toEqual(was.slice(2));
  });

  it("Enter і склеювання: половина рядка — зі своїм ритмом", () => {
    const v = noted();
    const was = starts(v);
    // Рядок ділиться на межі тактів: спершу слова, потім акорди над ними.
    change(v.A, () => {
      replaceIn(v.A, 0, "| C . . . |");
      replaceIn(v.A, 1, " Боже");
    });
    expect(starts(v)).toEqual(was.slice(0, 2));
  });

  it("акорд переписали чи перейменували — час той самий; дописали новий посеред — теж, склад уже під ним", () => {
    const v = noted();
    const was = starts(v);
    cut(v, 0, 6, 7);
    type(v, 0, 6, "Em");
    expect(starts(v)).toEqual(was);
    type(v, 0, 7, "7");
    expect(starts(v)).toEqual(was);
    // «C   F  |» — під новим акордом складів немає, решта — де була.
    change(v.A, () => {
      insertText(v.A, { line: 1, offset: 6 }, "   ");
      insertText(v.A, { line: 0, offset: 5 }, "F  ");
    });
    expect(starts(v)).toEqual(was);
  });

  it("склад приклеїли до дописаного слова — нота в нього, коли час правлять далі, та сама", () => {
    const v = vocal([{ chords: "| C   G |", words: "Ти  ю" }]);
    v.edit((s) => setVocalNote(s, v.lines()[0][1], 67));
    change(v.A, () => {
      insertText(v.A, { line: 1, offset: 3 }, "свя");
      deleteRange(v.A, { line: 1, offset: 6 }, { line: 1, offset: 7 });
    });
    expect(v.lines()[0].map((s) => [s.text, s.midi])).toEqual([["Ти", null], ["свяю", 67]]);
    stretch(v, 0, 24, 1);
    expect(v.lines()[0].map((s) => [s.text, s.midi])).toEqual([["Ти", null], ["свяю", 67]]);
  });

  it("акорд пересунули на наступний склад — той починається з ним, а попередній — так само задовго до нього; повернули — як було", () => {
    // Записано: під `Eb` співають «го», а за 1/16 — «ри».
    const v = vocal([{ chords: "|Gm F            |Eb |Gm|", words: "Є Ім'я, що рушить гори" }]);
    const find = (text: string) => v.lines()[0].findIndex((s) => s.text === text);
    const eb = () => v.sheet()[0].indexOf("|Eb");
    edited(v, find("го"), () => ({ from: 384 }));
    edited(v, find("ри"), () => ({ from: 408 }));
    const was = starts(v);
    expect(was.slice(-2)).toEqual(["го@384", "ри@408"]);
    type(v, 0, eb(), "  ");
    expect(v.sheet()[0].indexOf("Eb")).toBe(v.sheet()[1].indexOf("ри"));
    expect(starts(v)).toEqual([...was.slice(0, -2), "го@360", "ри@384"]);
    cut(v, 0, eb() - 2, eb());
    expect(starts(v)).toEqual(was);
    // Акорд стерли й набрали над «ри» заново.
    cut(v, 0, eb(), eb() + 3);
    type(v, 0, v.sheet()[1].indexOf("ри") - 1, "|Eb");
    expect(v.sheet()[0].indexOf("Eb")).toBe(v.sheet()[1].indexOf("ри"));
    expect(starts(v).slice(-2)).toEqual(["го@360", "ри@384"]);
  });

  it("акорд посеред слова пересунули на наступне — воно починається з ним; зсунуте потім у вокалі лишається, де поставили", () => {
    const v = vocal([{ chords: "|D4          |D2      |D|", words: "Ти не відступиш, Бог" }]);
    const from = (text: string) => v.lines()[0].find((s) => s.text === text)!.from;
    type(v, 0, v.sheet()[0].indexOf("|D2"), " ".repeat(v.sheet()[1].indexOf("ш") - v.sheet()[0].indexOf("D2")));
    expect(v.lines()[0].map((s) => s.text)).toEqual(["Ти", "не", "від", "сту", "пиш", "Бог"]);
    v.edit((s) => setVocalNote(s, v.lines()[0][5], 60));
    expect(from("Бог")).toBeGreaterThan(384);
    type(v, 0, v.sheet()[0].indexOf("|D2"), " ".repeat(v.sheet()[1].indexOf("Бог") - v.sheet()[0].indexOf("D2")));
    expect(from("Бог")).toBe(384);
    edited(v, v.lines()[0].findIndex((s) => s.text === "Бог"), () => ({ from: 408 }));
    expect(from("Бог")).toBe(408);
  });

  it("крапки, притиснуті до акорду, складів у кінець такту не збивають", () => {
    const wide = vocal([{ chords: "|G            D/F#|", words: "Вклоняються серця" }]);
    const dots = vocal([{ chords: "|G..          D/F#|", words: "Вклоняються серця" }]);
    // `G..` — три долі з чотирьох, `G` — дві: склади стоять так само рівно, лише в довшому акорді.
    expect(dots.lines()[0][1].from).toBeLessThanOrEqual(96);
    expect(wide.lines()[0][1].from).toBeLessThanOrEqual(96);
    // Крапки, розставлені над словами, — людина показала, де долі.
    expect(starts(vocal([{ chords: "|G   .  .    D/F#|", words: "Вклоняються серця" }]))[1]).toBe("ня@96");
  });

  it("акорд посеред складу його не ділить: склад звучить під тим, що над першою літерою, і правка часу зайвого не додає (SONG-194)", () => {
    const v = vocal([{ chords: "| C  G |", words: "Мій Бог" }]);
    expect(starts(v)).toEqual(["Мій@0", "Бог@144"]);
    v.edit((s) => setVocalNote(s, v.lines()[0][1], 67));
    expect(starts(v)).toEqual(["Мій@0", "Бог@144:67"]);
    move(v, 1, 48, 1);
    expect(starts(v)).toEqual(["Мій@0", "Бог@192:67"]);
    expect(v.sheet()[0].indexOf("G")).toBe(v.sheet()[1].indexOf("Бог"));
  });

  it("транспонували — у рядку з нотами склади ті самі й під своїми акордами", () => {
    const v = vocal([{ chords: "| A D E A |", words: "Небеса, радійте" }, { chords: "| A . D . | E . A . | D |", words: "Ти мій Бог, Ти мій Цар, Ти мій Спас" }]);
    [0, 1].forEach((ln) => v.edit((s) => setVocalNote(s, v.lines()[ln][0], 60)));
    const parts = () => v.lines().map((l) => l.map((s) => s.text));
    const chordOf = () => v.lines().map((l, ln) => l.map((s) => songBars(v.A, TS)[ln].blocks.findIndex((b) => s.from >= b.from && s.from < b.to)));
    const was = [parts(), chordOf()];
    const times = starts(v, 1);
    undoable(v.A, () => transposeSong(v.A, "A", "Asharp"));
    expect(v.sheet()[0]).toContain("Eb");
    expect([parts(), chordOf()]).toEqual(was);
    expect(starts(v, 1)).toEqual(times.map((s) => s.replace(":60", ":61")));
    undoable(v.A, () => transposeSong(v.A, "Asharp", "A"));
    expect([parts(), chordOf()]).toEqual(was);
  });
});

describe("Аркуш точний у початку рядка й в акорді на складі, але сітки не показує (SONG-200, ADR-0034)", () => {
  /** Рядок із пісні 219 (Вова 2026-12-28): «Eb» — рівно над «ри». */
  const ROW: LineInit[] = [{ chords: `${"|F".padEnd(19)}|Eb |Gm|`, words: "Є Ім'я, що рушить гори" }];
  const find = (v: Vocal, text: string) => v.lines()[0].findIndex((s) => s.text === text);
  const at = (v: Vocal, text: string) => v.lines()[0][find(v, text)];
  const over = (v: Vocal, chord: string) => v.sheet()[1][v.sheet()[0].indexOf(chord)];
  /** На скільки тіків «ри» вступає пізніше за «Eb». */
  const late = (v: Vocal) => at(v, "ри").from - songBars(v.A, TS)[0].blocks.find((b) => b.name === "Eb")!.from;

  it("склад, що відкриває акорд, зсунули у вокалі трохи далі — в Аркуші акорд і далі рівно над ним, а зсув зберігається", () => {
    const v = vocal(ROW);
    expect([over(v, "Eb"), late(v)]).toEqual(["р", 0]);
    move(v, find(v, "ри"), 24, 1);
    const [shown, sheet] = [v.show(0), v.sheet()];
    expect([over(v, "Eb"), late(v)]).toEqual(["р", 24]);
    expect(sheet[1]).toBe(` ${ROW[0].words}`);
    // Правка Аркуша поруч і транспонування зсуву не зачіпають.
    undoable(v.A, () => void insertText(v.A, { line: 1, offset: sheet[1].length }, " так"));
    expect([over(v, "Eb"), late(v)]).toEqual(["р", 24]);
    undo(v.A);
    undoable(v.A, () => transposeSong(v.A, "C", "Csharp"));
    expect(v.show(0)).toEqual(shown);
    undo(v.A);
    move(v, find(v, "ри"), 24, -1);
    expect([v.sheet(), late(v)]).toEqual([sheet, 0]);
  });

  it("слово, що відкриває акорд пізніше, стоїть рівно під ним; акорд пересунули й повернули — зсув на місці", () => {
    const v = vocal([{ chords: "|C  |G|", words: "Боже мій" }]);
    move(v, find(v, "мій"), 48, 1);
    expect(v.sheet()).toEqual(["|C   |G|", " Боже мій"]);
    expect([over(v, "G"), at(v, "мій").from]).toEqual(["м", 432]);
    undoable(v.A, () => void deleteRange(v.A, { line: 0, offset: 2 }, { line: 0, offset: 4 }));
    expect(over(v, "G")).toBe("е");
    undoable(v.A, () => void insertText(v.A, { line: 0, offset: 2 }, "  "));
    expect([over(v, "G"), at(v, "мій").from]).toEqual(["м", 432]);
  });

  it("час у вокалі не записано — склад під акордом починається рівно з ним, хоч би акорд стояв і не на сітці (п'ять слотів у такті)", () => {
    const v = vocal([{ chords: "|C . Am . .|", words: "Ти   мій" }]);
    const am = songBars(v.A, TS)[0].blocks.find((b) => b.name === "Am")!.from;
    expect(am % 12).not.toBe(0);
    expect([over(v, "Am"), at(v, "мій").from]).toEqual(["м", am]);
  });
});

describe("слова починаються з початку рядка (SONG-197, ADR-0031)", () => {
  /** Пісня 223 (Вова 2026-12-27): такт іде крізь назву частини, а «Є» співають то під F, то під Eb. */
  const SONG: LineInit[] = [
    { chords: "|Gm." },
    { words: "/1 куплет:" },
    { chords: ". . F . . . |Eb                   |Gm.", words: "Є Ім'я, що рушить гори" },
    { chords: "..    F   .   .   . |Eb |Gm.", words: "Прокладає в морі шлях" },
  ];
  /** Час усього в пісні — від її початку: межа рядків його не міняє. */
  const absolute = (v: Vocal, song: Song = v.A) => {
    const bars = songBars(song, TS);
    const start = (ln: number) => bars.slice(0, ln).reduce((sum, b) => sum + b.ticks, 0);
    return {
      total: start(bars.length),
      chords: bars.flatMap((b, ln) => b.blocks.filter((x) => !x.tail).map((x) => `${x.name}@${start(ln) + x.from}`)),
      sung: v.lines(song).map((line, ln) => line.map((s) => `${s.text}@${start(ln) + s.from}-${start(ln) + s.to}`)).filter((l) => l.length),
    };
  };
  /** Перший склад рядка `ln` — на `by` тіків далі чи раніше. */
  const shift = (v: Vocal, ln: number, by: number) => v.edit((s) => vocalEdit(s, v.lines()[ln][0], { from: v.lines()[ln][0].from + by })?.write());

  it("перший склад зсунули під інший акорд — акорди перед ним переходять у кінець попереднього рядка", () => {
    const v = vocal(SONG);
    const was = absolute(v);
    shift(v, 2, 288);
    expect(v.sheet()).toEqual(["|Gm F|", "/1 куплет:", "|Eb               |Gm.", " Є Ім'я, що рушить гори", SONG[3].chords, SONG[3].words]);
    const now = absolute(v);
    expect([now.total, now.chords, now.sung[1]]).toEqual([was.total, was.chords, was.sung[1]]);
    expect(now.sung[0][0]).toMatch(/^Є@384-/); // 96 тіків «|Gm.» і 288 руху
    // Один крок скасування, у другого учасника — те саме.
    expect(textLines(v.B).map((t) => t.text)).toEqual(v.sheet());
    expect(absolute(v, v.B)).toEqual(now);
    undo(v.A);
    expect(v.sheet()).toEqual(SONG.flatMap((l) => [l.chords, l.words].filter(Boolean)));
    expect(absolute(v)).toEqual(was);
  });

  it("раніше за початок рядка — акорди вертаються з кінця попереднього, поки під ними не співають", () => {
    const v = vocal(SONG);
    const was = absolute(v);
    shift(v, 2, 288);
    shift(v, 2, -192);
    expect(v.sheet().slice(0, 4)).toEqual(["|Gm", "/1 куплет:", "F      |Eb         |Gm.", "Є Ім'я, що рушить гори"]);
    expect(absolute(v)).toMatchObject({ total: was.total, chords: was.chords });
    expect(absolute(v).sung[1]).toEqual(was.sung[1]);
    // Під акордами попереднього рядка співають — далі нікуди.
    const w = vocal([{ chords: "| C . . . |", words: "Боже" }, { chords: "| F | G |", words: "Ти мій" }]);
    stretch(w, 1, 384, 1);
    expect(edited(w, 0, () => ({ from: -96 }), 1)).toBe(false);
  });

  it("попереднього рядка акордів немає чи дописувати в нього не можна — акорди стають окремим рядком; повернули — знову один", () => {
    const v = vocal([{ chords: "| C | G | Am |", words: "Боже мій" }]);
    shift(v, 0, 384);
    expect(v.sheet()).toEqual(["|C|", "|G   |Am|", " Боже мій"]);
    shift(v, 1, -384);
    expect(v.sheet()).toEqual(["|C   |G |Am|", " Боже мій"]);
    // За «x2» дописане читалось би як повторене.
    const w = vocal([{ chords: "| C | x2", words: "Слава" }, { chords: "| F | G |", words: "Боже мій" }]);
    shift(w, 1, 384);
    expect(w.sheet()).toEqual(["| C | x2", "Слава", "|F|", "|G|", " Боже мій"]);
  });

  it("слова попереднього рядка ширші за його акорди — новий акорд стає над найближчим складом, а не над чужим", () => {
    const v = vocal([{ chords: "| C |", words: "Довгі слова тут" }, { chords: "| F . G . |", words: "Боже мій" }]);
    const was = absolute(v);
    shift(v, 1, 192);
    expect(v.sheet()).toEqual(["| C        |F", "Довгі слова тут", "G|", "Боже мій"]);
    expect(absolute(v)).toMatchObject({ total: was.total, chords: was.chords });
    expect(absolute(v).sung[0]).toEqual(was.sung[0]);
  });

  it("слова, що вже стоять посеред рядка, стають на місце з першою ж правкою часу; правка ноти Аркуша не чіпає", () => {
    const seed = [{ chords: "| C | F | G |", words: "          Боже мій" }];
    const v = vocal(seed);
    edited(v, 0, () => ({ midi: 60 }));
    expect(v.sheet()).toEqual([seed[0].chords, seed[0].words]);
    v.edit((s) => vocalEdit(s, v.lines()[0][2], { to: v.lines()[0][2].to - 48 })?.write());
    expect(v.sheet()).toEqual(["|C|F|", "|G|", " Боже мій"]);
  });

  it("акорд стає першим у рядку — слово під колишнім першим не ділиться; акорди без часу лишаються, де були", () => {
    const v = vocal([{ chords: "| C | A |" }, { chords: "| E        | A |", words: "Бог благий" }]);
    shift(v, 1, -96);
    expect(v.lines().flat().map((s) => s.text)).toEqual(["Бог", "бла", "гий"]);
    const w = vocal([{ chords: "C | F |" }, { chords: "| G | G |", words: "Боже мій" }]);
    shift(w, 1, -96);
    expect(w.sheet()).toEqual(["C |", "|F|G |G|", " Боже мій"]);
  });

  it("описка в акорді: шматок сам уже не читався б як акорди — рядок лишається цілим", () => {
    const v = vocal([{ chords: "| А . . Bm | F |", words: "Боже мій" }]); // «А» — кирилицею
    shift(v, 0, 288);
    expect(v.sheet()).toHaveLength(2);
    expect(v.sheet()[0]).toBe("|А.. Bm|F|");
  });

  it("слова з відступом перед `/` не стають структурною приміткою; слова без тактів не дістають часу від чужого акорду", () => {
    const v = vocal([{ chords: "| C | F |", words: "   /Осанна" }]);
    shift(v, 0, 384);
    expect(v.sheet()).toEqual(["| C | F |", "   /Осанна"]);
    const w = vocal([{ chords: ". G |", words: "Без тактів" }, { chords: "| C | F |", words: "Боже мій" }]);
    shift(w, 1, 384);
    expect(w.sheet().slice(0, 3)).toEqual([". G |", "Без тактів", "|C|"]);
    expect(w.lines()[0]).toEqual([]);
  });

  it("у попереднього рядка такт із п'яти слотів — його склади стоять, де й стояли", () => {
    const v = vocal([{ chords: "|C . G|Am . .", words: "Твоє світло   серед ночі" }, { chords: ". G  |", words: "   Осанна" }]);
    const was = absolute(v);
    shift(v, 1, 24);
    expect(v.sheet()[2].startsWith("G")).toBe(true);
    expect(absolute(v).sung[0]).toEqual(was.sung[0]);
  });

  it("таби, задуми й примітки звучать, де й звучали", () => {
    const v = vocal(SONG);
    let tab = "";
    undoable(v.A, () => {
      tab = addLane(v.A, "tab", linesOf(v.A));
      const rows = layout(v.A);
      tapNote(staffSlotForWrite("tab", rows[0].line, tab), TS, 48, 0, "3", 48);
      [48, 240, 384].forEach((t) => tapNote(staffSlotForWrite("tab", rows[2].line, tab), TS, t, 1, "5", 48));
      addPlan(v.A, { ln: 0, tick: 48 }, { ln: 2, tick: 192 }, "x", null, "тихо");
      addPlan(v.A, { ln: 1, tick: 0 }, { ln: 2, tick: 480 }, "x", null, "з назви частини");
      addNoteText(v.A, { line: 2, offset: 4 }, { line: 2, offset: 5 }, { id: "n", author: "x", visibleFor: ["x"], color: "#fff", body: "F!" });
    });
    const placed = () => {
      const [rows, bars] = [layout(v.A), songBars(v.A, TS)];
      const start = (ln: number) => bars.slice(0, ln).reduce((sum, b) => sum + b.ticks, 0);
      return {
        tab: rows.flatMap((r, ln) => staffColumns("tab", r.line.get(tab), TS, bars[ln].ticks).map((c) => `${start(ln) + c.time}:${c.notes.map((n) => n.value)}:${c.length}`)),
        plans: resolvePlans(v.A).map((p) => `${p.plan.body}:${songTick(v.A, p.start)}-${songTick(v.A, p.end)}`).sort(),
        notes: resolveNotes(v.A, null, () => true).flatMap((n) => n.pieces.map((p) => textLines(v.A)[p.tl].text.slice(p.from, p.to))),
      };
    };
    const was = placed();
    expect(was.tab).toHaveLength(4);
    expect(was.notes).toEqual(["F"]);
    shift(v, 2, 288);
    expect(v.sheet()[0]).toBe("|Gm F|");
    expect(placed()).toEqual(was);
    shift(v, 2, -192);
    expect(placed()).toEqual(was);
    undo(v.A);
    undo(v.A);
    expect(placed()).toEqual(was);
  });

  it("запис акордів — найкоротший, а час той самий (SONG-198, ADR-0032)", () => {
    for (const [chords, short] of [
      ["| G . . . | G . Em . | D . . . |", "|G|G Em|D|"],
      ["| G...  Em... |", "|G Em|"],
      ["| G . . D/F# | Am|", "|G.. D/F#|Am|"],
      ["| . . . D/F# | G |", "|...D/F#|G|"], // крапки на початку такту — тиша, а не чийсь хвіст
      ["| G . . . . . . D | C |", "|G...... D|C|"],
      ["| . . . . | G |", "|.|G|"],
      ["| G _ . . | C |", "|G _..|C|"],
      ["| A . B | D . |", "|A. B|D|"], // три слоти в 4/4 — помилка людини, її не чіпаємо
      ["| C . ! . | G . |", "|C. !.|G|"],
      ["| G . | D . | x2", "|G|D| x2"],
      ["  | G . | D . Em", "|G|D. Em"], // незакритий такт часу не має
      ["|G|G Em|D|", "|G|G Em|D|"],
    ]) {
      const v = vocal([{ chords, words: "Ти" }]);
      const was = absolute(v);
      v.edit((s) => vocalEdit(s, v.lines()[0][0], { to: 48 })?.write());
      expect(v.sheet(), chords).toEqual([short, short.startsWith("|") ? " Ти" : "Ти"]);
      expect(absolute(v), chords).toMatchObject({ total: was.total, chords: was.chords });
      expect(textLines(v.B).map((t) => t.text)).toEqual(v.sheet());
    }
  });

  it("склад вступає посеред акорду, під яким ще не співали, — акорд стоїть над ним, без крапок (SONG-200)", () => {
    const seed: LineInit[] = [{ chords: "| Em |" }, { words: "/1 куплет" }, { chords: "| G . . . | D . . . |", words: "Боже мій" }];
    for (const [by, above, row] of [
      [12, "| Em |", /^\|G +\|D\|$/],
      [96, "| Em |", /^\|G +\|D\|$/],
      [180, "| Em |", /^\|G +\|D\|$/],
      [192, "| Em |G", /^ *\|D\|$/],
      [300, "| Em |G", /^ *\|D\|$/],
      [384, "| Em |G|", /^\|D\|$/],
      [-96, "| Em", /^ *\|G +\|D\|$/],
      [-240, "", /^\| ?Em *\|G +\|D\|$/],
    ] as const) {
      const v = vocal(seed);
      const was = absolute(v);
      shift(v, 2, by);
      expect(v.sheet().slice(0, 2), `${by}`).toEqual([above, "/1 куплет"]);
      expect(v.sheet().slice(-2), `${by}`).toEqual([expect.stringMatching(row), row.source.startsWith("^ *") ? "Боже мій" : " Боже мій"]);
      expect(absolute(v)).toMatchObject({ total: was.total, chords: was.chords });
      expect(absolute(v).sung[0][0]).toMatch(new RegExp(`^Бо@${384 + by}-`));
      expect(absolute(v, v.B)).toEqual(absolute(v));
      undo(v.A);
      expect(absolute(v)).toEqual(was);
    }
  });

  it("вище — лише акорди без тактів: новий рядок стає над своїм, а не на початку пісні; `/F#` не стає приміткою", () => {
    const v = vocal([{ chords: "F G" }, { words: "Алилуя" }, { chords: "|G   |D/F# Em|", words: "Твоя благодать" }]);
    const was = absolute(v);
    shift(v, 1, 192);
    expect(v.sheet()).toEqual(["F G", "Алилуя", "|G |D/F# Em|", " Твоя    благодать"]);
    shift(v, 1, 192);
    expect(v.sheet()).toEqual(["F G", "Алилуя", "|G|", "|D/F# Em|", " Твоя благодать"]);
    expect(absolute(v)).toMatchObject({ total: was.total, chords: was.chords });
    const w = vocal([{ chords: "| G |" }, { chords: "   /F# Em |", words: "Твоя" }]);
    move(w, 1, 96, 1, 1);
    expect(w.sheet()).toEqual(["| G |", " /F# Em|", " Тво_я"]);
  });

  it("примітка, поставлена на крапку, її тримає; такт, що йде в наступний рядок, ділиться, як був", () => {
    const v = vocal([{ chords: "| G . . . | D . . . |", words: "Ти" }, { chords: "| C | Em . . .", words: "Бог" }, { chords: ". . . D/F# | G |", words: "мій" }]);
    undoable(v.A, () => addNoteText(v.A, { line: 0, offset: 6 }, { line: 0, offset: 9 }, { id: "n", author: "x", visibleFor: ["x"], color: "#fff", body: "тихо" }));
    const marked = () => resolveNotes(v.A, null, () => true).flatMap((n) => n.pieces.map((p) => textLines(v.A)[p.tl].text.slice(p.from, p.to)));
    expect(marked()).toEqual([". ."]);
    v.edit((s) => vocalEdit(s, v.lines()[0][0], { to: 48 })?.write());
    expect(v.sheet()[0]).toBe("|G.|D|"); // третя й четверта долі — одна крапка
    expect(marked()).toEqual(["."]);
    undo(v.A);
    expect(marked()).toEqual([". ."]);
    v.edit((s) => vocalEdit(s, v.lines()[1][0], { to: 48 })?.write());
    expect(v.sheet().slice(2)).toEqual(["|C |Em...", " Бог", ". . . D/F# | G |", "мій"]);
  });

  it("поки тягнуть до початку рядка, склад видно в тактах попереднього", () => {
    const v = vocal([{ chords: "| C | F |" }, { chords: "| G |", words: "Боже" }]);
    const line = vocalEdit(v.at(v.A), v.lines()[1][0], { from: -96 })!.line;
    expect(line[0].from).toBe(-96);
    const bars = vocalBars(v.A, [[], line], TS, null).map((b) => b.view.syllables.map((s) => `${s.text}@${s.from}`));
    expect(bars.slice(0, 2)).toEqual([[], ["Бо@288"]]);
    expect(bars[2][0]).toBe("Бо@0"); // тягнеться через риску
  });

  it("такт спільний для двох рядків — у ньому обидві частини складу, який тягнуть через межу, і ключі в них різні", () => {
    const v = vocal([{ chords: "|G . . " }, { chords: "D/F#|G|", words: "Одне" }]);
    const line = vocalEdit(v.at(v.A), v.lines()[1][0], { from: -24 })!.line;
    const [bar] = vocalBars(v.A, [[], line], TS, line[0].key).map((b) => b.view.syllables);
    expect(bar.slice(0, 2).map((s) => [s.key === line[0].key, s.from, s.past, s.picked])).toEqual([[true, 264, 0, true], [true, 288, 24, true]]);
    expect(new Set(bar.map(pieceKey)).size).toBe(bar.length);
  });
});

describe("затакт: рядок вступає під акордом, під яким ще співав попередній (SONG-200, ADR-0039)", () => {
  /** Приспів із пісні 223 (Вова 2026-12-28), як його записувала 2.57.2; другий «G» — уже за словами. */
  const CHORUS: LineInit[] = [
    { chords: `${"|G".padEnd(32)}|G`, words: "Погляд здійми, бо вже йде наш Цар" },
    { chords: ".            |Em           |Em..", words: "Світло для світу досягає нас" },
    { chords: ".....          |Bm|", words: "Вся слава на землі" },
  ];
  /** Склади в часі пісні. */
  const sung = (v: Vocal, song: Song = v.A) => v.lines(song).flatMap((line, ln) => line.map((s) => `${s.text}@${startOf(song, ln) + s.from}-${startOf(song, ln) + s.to}`));
  const chords = (v: Vocal) => songBars(v.A, TS).flatMap((b, ln) => b.blocks.filter((x) => !x.tail).map((x) => `${x.name}@${startOf(v.A, ln) + x.from}`));
  /** Рядки 1 і 2 — такими, як після будь-якої правки часу в них: час той самий. */
  const respelled = () => {
    const v = vocal(CHORUS);
    const was = [sung(v), chords(v)];
    [1, 2].forEach((ln) => [48, -48].forEach((by) => edited(v, 1, (s) => ({ from: s.from + by }), ln)));
    return { v, was };
  };

  it("рядок починається відступом, а не крапками, і час складів той самий", () => {
    const { v, was } = respelled();
    expect(v.sheet()).toEqual([
      `${"|G".padEnd(29)}|G`,
      "Погляд здійми, бо вже йде наш Цар",
      "             |Em        |Em",
      "Світло для світу досягає нас",
      "               |Bm|",
      "Вся слава на землі",
    ]);
    expect([sung(v).map((s) => s.split("-")[0]), chords(v)]).toEqual([was[0].map((s) => s.split("-")[0]), was[1]]);
    expect(sung(v, v.B)).toEqual(sung(v));
    // Перші склади — ще до риски, у такті попереднього рядка.
    expect(v.lines()[1][0].from).toBe(-192);
  });

  it("набрали руками — затакт веде вісімками рівно до риски; такт закрито чи слова не раніше за риску — затакту немає", () => {
    const v = vocal([{ chords: "|G  |G", words: "Наш Цар" }, { chords: "       |Em|", words: "Світло для" }]);
    expect(v.lines()[1].map((s) => `${s.text}@${s.from}`)).toEqual(["Світ@-144", "ло@-96", "для@-48"]);
    expect(v.lines()[0][1].to).toBe(startOf(v.A, 1) - 144); // попередній рядок доспівують до затакту
    for (const [above, row] of [["|G  |G|", "       |Em|"], ["|G  |G", "|Em|"], ["|G  |G", " .   |Em|"]]) {
      expect(vocal([{ chords: above, words: "Наш Цар" }, { chords: row, words: "Світло для" }]).lines()[1][0].from, `${above} ${row}`).toBeGreaterThanOrEqual(0);
    }
  });

  it("пересунули затакт рівно на акорд — той стоїть над словом; повернули — знову відступ; скасування повертає все", () => {
    const { v } = respelled();
    const [was, sheet] = [sung(v), v.sheet()];
    edited(v, 0, () => ({ from: 0 }), 1);
    expect(v.sheet().slice(0, 3)).toEqual([expect.stringMatching(/\|G$/), sheet[1], expect.stringMatching(/^\|Em/)]);
    edited(v, 0, () => ({ from: -192 }), 1);
    expect(v.sheet()[2]).toMatch(/^ +\|Em/);
    undo(v.A);
    undo(v.A);
    expect([sung(v), v.sheet()]).toEqual([was, sheet]);
  });

  it("попередній рядок доспівують не далі за затакт, а правка в ньому затакту не рухає", () => {
    const { v } = respelled();
    const next = sung(v).slice(v.lines()[0].length);
    const last = v.lines()[0].length - 1;
    for (let k = 0; k < 6; k++) stretch(v, last, 48, 1);
    expect(v.lines()[0][last].to).toBeLessThanOrEqual(startOf(v.A, 1) - 192);
    move(v, 0, 48, 1);
    expect(sung(v).slice(last + 1)).toEqual(next);
  });

  it("транспонування й нота часу затакту не міняють", () => {
    const { v } = respelled();
    v.edit((s) => setVocalNote(s, v.lines()[1][0], 60));
    const was = sung(v);
    undoable(v.A, () => transposeSong(v.A, "G", "A"));
    expect(sung(v)).toEqual(was);
  });

  it("затакт стоїть і звучить у такті попереднього рядка, під його акордом", () => {
    const { v } = respelled();
    const first = v.lines()[1][0];
    expect(chordAt(v.A, TS, first)?.name).toBe("G");
    const bars = vocalBars(v.A, v.lines(), TS, null).map((b) => b.view.syllables.map((s) => s.text));
    expect(bars[1]).toContain("Світ");
    const voice = (ln: number) => vocalPlan(v.A, v.id, ln)!.hits.flatMap((h) => (h.kind === "voice" ? [h.key] : []));
    expect(voice(0)).toContain(first.key);
    expect(voice(1)).not.toContain(first.key);
    expect([0, 1, 2].flatMap(voice)).toEqual(v.lines().flat().map((s) => s.key));
  });
});

describe("акорд стоїть над складом, чий початок до нього найближчий (SONG-200, ADR-0040)", () => {
  /** Приспів пісні 223 (Вова 2026-12-29): «ми» — на вісімку раніше за G, «бо» — на чверть пізніше, «Цар» — на вісімку раніше за друге G. */
  const PRAISE: LineInit[] = [
    { chords: `${"|C".padEnd(14)}|${"G".padEnd(17)}|G`, words: "Погляд здійми, бо вже йде наш Цар" },
    { chords: "|Em|Em|", words: "Світло для світу" },
  ];
  const TIMES = [0, 48, 96, 336, 480, 528, 576, 672, 720];
  const over = (v: Vocal, chord: string, nth = 0) => {
    const at = [...v.sheet()[0].matchAll(new RegExp(chord, "g"))][nth].index;
    return v.sheet()[1].slice(at, at + 2);
  };
  const sung = (v: Vocal, song: Song = v.A) => v.lines(song).map((line, ln) => line.map((s) => `${s.text}@${startOf(song, ln) + s.from}-${startOf(song, ln) + s.to}`));
  const chords = (v: Vocal) => songBars(v.A, TS).flatMap((b, ln) => b.blocks.filter((x) => !x.tail).map((x) => `${x.name}@${startOf(v.A, ln) + x.from}`));
  const set = (v: Vocal, ln: number, times: readonly number[]) => undoable(v.A, () => placeTaps(v.A, v.lines()[ln].map((s, i) => ({ key: s.key, at: startOf(v.A, ln) + times[i] }))));
  const type = (v: Vocal, tl: number, text: string) => v.sheet(tl, text);

  it("склад, що трохи випередив акорд, — під ним, а перед словами — пробіл під рискою", () => {
    const v = vocal([{ chords: "|C|G|G|", words: PRAISE[0].words }]);
    set(v, 0, TIMES);
    expect(v.sheet()).toEqual(["|C         |G                 |G|", " Погляд здійми, бо вже йде наш Цар"]);
    expect([over(v, "C"), over(v, "G"), over(v, "G", 1)]).toEqual(["По", "ми", "Ца"]);
    expect(v.lines()[0].map((s) => s.from)).toEqual(TIMES);
    expect(sung(v, v.B)).toEqual(sung(v));
  });

  it("далі від акорду, ніж перший у ньому, чи ближче до свого — лишається під своїм; порівну — попередній", () => {
    for (const [mine, next, on] of [[336, 432, "мі"], [336, 420, "ти"], [180, 700, "ти"], [192, 576, "мі"], [204, 700, "мі"]] as const) {
      const v = vocal([{ chords: "|C|G|", words: "Бог мій тихо" }]);
      set(v, 0, [0, mine, next, 744]);
      expect(over(v, "G"), `${mine} ${next}`).toBe(on);
      expect(v.lines()[0].map((s) => s.from)).toEqual([0, mine, next, 744]);
    }
  });

  it("склад рівно між двома акордами — під правим, лише коли лівому є над чим стояти", () => {
    const on = (times: number[], words: string) => {
      const v = vocal([{ chords: "|C|G|D|", words }]);
      set(v, 0, times);
      expect(v.lines()[0].map((s) => s.from)).toEqual(times);
      return ["C", "G", "D"].map((chord) => over(v, chord));
    };
    // «бла» — рівно між G і D: під G ще є «мій», тож D бере її, а не «го».
    expect(on([0, 384, 576, 960], "Бог мій бла го")).toEqual(["Бо", "мі", "бл"]);
    // Те саме, але «мій» ближче до C: G лишився б ні над чим.
    expect(on([0, 144, 576, 960], "Бог мій бла го")).toEqual(["Бо", "бл", "го"]);
    // Усі посередині — кожен акорд над попереднім.
    expect(on([0, 192, 576, 960], "Бог мій бла го")).toEqual(["Бо", "мі", "бл"]);
  });

  it("рядок вступає рівно посеред акорду — той нагорі, а наступний над першим складом", () => {
    const v = vocal([{ chords: "|C|", words: "Бог" }, { chords: "|G|D|", words: "Боже мій" }]);
    undoable(v.A, () => placeTaps(v.A, v.lines()[1].map((s, i) => ({ key: s.key, at: 384 + 192 + i * 384 }))));
    expect(v.sheet()).toEqual(["|C|G|", "Бог", "|D|", " Боже мій"]);
    expect(v.lines()[1][0].from).toBe(-192);
    const was = v.sheet().slice(2);
    undoable(v.A, () => alignSheet(v.A));
    expect(v.sheet().slice(2)).toEqual(was);
  });

  it("акорд пересунули з такого складу на наступний — той починається з ним; повернули — знову, як записано", () => {
    const v = vocal([{ chords: "|C|G|", words: "Боже мій" }]);
    set(v, 0, [0, 336, 480]);
    expect(over(v, "G")).toBe("же");
    const [row, was] = [v.sheet()[0], sung(v)];
    type(v, 0, "|C   |G|");
    expect(over(v, "G")).toBe("мі");
    expect(v.lines()[0].map((s) => s.from)).toEqual([0, 240, 384]);
    type(v, 0, row);
    expect(sung(v)).toEqual(was);
  });

  it("рядок, чий перший склад трохи випередив акорд, починається з цього акорду, а не затактом", () => {
    const v = vocal([{ chords: "|C|", words: "Боже" }, { chords: "|G|D|", words: "Слава тобі" }]);
    undoable(v.A, () => placeTaps(v.A, [...v.lines()[0], ...v.lines()[1]].map((s, i) => ({ key: s.key, at: [0, 96, 360, 432, 816, 912][i] }))));
    expect(v.sheet()[2]).toMatch(/^\|G/);
    expect(v.sheet()[3]).toMatch(/^ Сла/);
    expect(v.lines()[1][0].from).toBe(-24);
    expect(v.lines()[0][1].to).toBeLessThanOrEqual(360);
    expect(chordAt(v.A, TS, v.lines()[1][0])?.name).toBe("C"); // звучить ще під C, а стоїть під G
  });

  it("узгодити всю пісню: рядки, яких не правили, — теж, звучить усе, де й звучало; вдруге міняти нічого; один крок скасування (SONG-204)", () => {
    const v = vocal([...PRAISE, { words: "/Приспів" }, { words: "без тактів" }, { chords: "| G . . . | D . . . |", words: "Боже мій" }, { chords: "F G", words: "Алилуя" }]);
    const [was, sheet] = [[sung(v), chords(v)], v.sheet()];
    undoable(v.A, () => alignSheet(v.A));
    expect([sung(v), chords(v)]).toEqual(was);
    expect(v.sheet().slice(4)).toEqual(["/Приспів", "без тактів", expect.stringMatching(/^\|G +\|D\|$/), " Боже мій", "F G", "Алилуя"]);
    expect(textLines(v.B).map((t) => t.text)).toEqual(v.sheet());
    const once = v.sheet();
    undoable(v.A, () => alignSheet(v.A));
    expect(v.sheet()).toEqual(once);
    undo(v.A);
    expect(v.sheet()).toEqual(sheet);
    expect([sung(v), chords(v)]).toEqual(was);
  });
});

describe("перший акорд рядка — нагорі, коли рядок займає не більше за його половину (SONG-200, ADR-0041)", () => {
  const seed: LineInit[] = [{ chords: "|C|", words: "Бог" }, { words: "/Приспів" }, { chords: "|G|D|", words: "Боже мій" }];
  const enter = (v: Vocal, at: number) => undoable(v.A, () => placeTaps(v.A, v.lines()[2].map((s, i) => ({ key: s.key, at: 384 + at + i * 48 }))));
  const sung = (v: Vocal, song: Song) => v.lines(song).flatMap((line, ln) => line.map((s) => `${s.text}@${startOf(song, ln) + s.from}`));

  it("більше за половину — лишається, рівно половина — іде в кінець верхнього рядка; вступили раніше — вертається", () => {
    const v = vocal(seed);
    enter(v, 180);
    expect(v.sheet()).toEqual(["|C|", "Бог", "/Приспів", expect.stringMatching(/^\|G +\|D\|$/), " Боже мій"]);
    enter(v, 192);
    expect(v.sheet()).toEqual(["|C|G", "Бог", "/Приспів", expect.stringMatching(/^ +\|D\|$/), "Боже мій"]);
    expect(sung(v, v.A)).toEqual(["Бог@0", "Бо@576", "же@624", "мій@672"]);
    expect(sung(v, v.B)).toEqual(sung(v, v.A));
    undoable(v.A, () => alignSheet(v.A));
    expect(v.sheet()).toEqual(["|C |G", " Бог", "/Приспів", expect.stringMatching(/^ +\|D\|$/), "Боже мій"]);
    const [first] = v.lines()[2];
    v.edit((s) => vocalEdit(s, first, { from: first.from - 120 })?.write());
    expect(v.sheet()[3]).toMatch(/^\|G +\|D\|$/);
  });

  it("єдиний акорд рядка й акорд, якому нагорі нема куди стати, лишаються", () => {
    const v = vocal([{ chords: "|C|", words: "Слава" }, { chords: "|G|", words: "Бог" }]);
    undoable(v.A, () => placeTaps(v.A, [{ key: v.lines()[1][0].key, at: 384 + 288 }]));
    expect(v.sheet()).toEqual(["|C|", expect.any(String), "|G|", " Бог"]);
    const w = vocal([{ chords: "|G|D|", words: "Боже мій" }]);
    undoable(w.A, () => placeTaps(w.A, w.lines()[0].map((s, i) => ({ key: s.key, at: 240 + i * 48 }))));
    expect(w.sheet()[0]).toMatch(/^\|G/);
  });
});

describe("запис ритму тапами (SONG-203)", () => {
  const LINES: LineInit[] = [
    { chords: "|C   |G |", words: " Боже мій" },
    { chords: "|Am   |F |", words: " Слава тобі" },
  ];
  /** Склади пісні в її часі. */
  const sung = (v: Vocal, lines = v.lines()) => lines.flatMap((line, ln) => inSong(v, line, ln)).map((s) => `${s.text || "~"}@${s.from}-${s.to}`);
  /** Настукати склади поспіль від `first`: те, що було на екрані до запису, і є те, що записалось. */
  const take = (v: Vocal, first: number, at: number[]) => {
    const flat = v.lines().flat().filter((s) => !s.extra);
    const taps = at.map((tick, i) => ({ key: flat[first + i].key, at: tick }));
    const shown = sung(v, tappedVocal(v.at(v.A), taps));
    undoable(v.A, () => placeTaps(v.A, taps));
    expect(sung(v)).toEqual(shown);
    return shown;
  };

  it("склад стає, де тапнули, і тягнеться до наступного, але не довше чверті такту; решта рядка йде слідом", () => {
    const v = vocal(LINES);
    const was = sung(v);
    expect(was).toEqual(["Бо@0-144", "же@144-384", "мій@384-768", "Сла@768-960", "ва@960-1152", "то@1152-1392", "бі@1392-1536"]);
    expect(take(v, 0, [96, 144, 432])).toEqual(["Бо@96-144", "же@144-240", "мій@432-528", ...was.slice(3)]);
    expect(take(v, 3, [768, 864])).toEqual(["Бо@96-144", "же@144-240", "мій@432-528", "Сла@768-864", "ва@864-960", "то@1056-1296", "бі@1296-1536"]);
    // Уся серія тапів — один крок скасування, у другого учасника — те саме.
    expect(v.show(0, v.B)).toEqual(v.show(0));
    undo(v.A);
    undo(v.A);
    expect(sung(v)).toEqual(was);
    expect(v.sheet()).toEqual(LINES.flatMap((l) => [l.chords, l.words]));
  });

  it("акорди посеред складів — тапів рівно стільки, скільки складів", () => {
    const v = vocal([{ chords: "|C   G  |D |", words: "Боже мій Спас" }]);
    expect(v.lines()[0].map((s) => s.text)).toEqual(["Бо", "же", "мій", "Спас"]);
    expect(take(v, 0, [0, 96, 192, 384])).toEqual(["Бо@0-96", "же@96-192", "мій@192-288", "Спас@384-480"]);
  });

  it("чверть такту — в кожному розмірі своя", () => {
    const v = vocal(LINES);
    undoable(v.A, () => writeMeta(v.A.doc, { timeSignature: "6/8" }));
    undoable(v.A, () => placeTaps(v.A, v.lines()[0].map((s, i) => ({ key: s.key, at: i * 192 }))));
    expect(v.show(0)).toEqual(["Бо@0-72", "же@192-264", "мій@384-456"]);
  });

  it("рядок доспівали вже на місці наступного — той починається слідом, а межа рядків переїхала", () => {
    const v = vocal(LINES);
    expect(take(v, 1, [720, 816]).slice(1, 4)).toEqual(["же@720-816", "мій@816-840", expect.stringMatching(/^Сла@840-/)]);
    // Наступний рядок настукали теж — він став на своє.
    expect(take(v, 3, [960, 1056, 1152, 1248]).slice(3)).toEqual(["Сла@960-1056", "ва@1056-1152", "то@1152-1248", "бі@1248-1344"]);
  });

  it("наступний рядок вступає раніше — попередній віддає йому акорди, коли доспівав", () => {
    const v = vocal(LINES);
    const at = [0, 48, 96, 288, 336, 624, 672];
    expect(take(v, 0, at).map((s) => Number(s.split(/[@-]/)[1]))).toEqual(at);
    expect(v.sheet()).toEqual(["|C", " Боже мій", "  |G   |Am|F|", "Слава тобі"]);
  });

  it("настукали ще під вступом — склади там і стають, хоч акорди вступу й у кількох рядках", () => {
    const v = vocal([{ words: "/Вступ:" }, { chords: "|C|G|" }, { chords: "|Am|" }, { words: "/1 куплет:" }, ...LINES]);
    expect(take(v, 0, [48, 144, 336]).slice(0, 3)).toEqual(["Бо@48-144", "же@144-240", "мій@336-432"]);
    undo(v.A);
    expect(v.sheet().slice(0, 4)).toEqual(["/Вступ:", "|C|G|", "|Am|", "/1 куплет:"]);
  });

  it("між рядками слів — рядок самих акордів: настукали раніше за нього — він переходить до нижнього", () => {
    const v = vocal([LINES[0], { chords: "|Em|" }, LINES[1]]);
    expect(take(v, 0, [0, 96, 192, 288, 384]).slice(0, 5)).toEqual(["Бо@0-96", "же@96-192", "мій@192-288", "Сла@288-384", "ва@384-480"]);
  });

  it("верхнього рядка не тапали, а цей вступає ще на його останньому складі — той коротшає", () => {
    const v = vocal(LINES);
    expect(take(v, 3, [672, 768]).slice(2, 5)).toEqual(["мій@384-672", "Сла@672-768", "ва@768-864"]);
  });

  it("рядок цілком усередині такту: він стоїть від риски, а час складів — той, що настукали", () => {
    const v = vocal([
      { chords: "|C  |", words: "Боже" },
      { chords: "|G  |", words: "мій" },
      { chords: "|Am |", words: "Слава" },
    ]);
    const lines = take(v, 0, [0, 96, 432, 672, 768]);
    expect(lines).toEqual(["Бо@0-96", "же@96-192", "мій@432-528", "Сла@672-768", "ва@768-864"]);
    expect(v.sheet().filter((_, i) => i % 2 === 0)).toEqual(["|C|", "|G", "  |Am|"]);
    // Те саме під вступом із кількох рядків: риска — далеко над рядком.
    const w = vocal([{ chords: "|C|" }, { chords: "|G|" }, { chords: "|Am|" }, { chords: "|F  |", words: "Боже" }, { chords: "|G  |", words: "мій" }]);
    expect(take(w, 0, [48, 96, 144])).toEqual(["Бо@48-96", "же@96-144", "мій@144-240"]);
  });

  it("склади перед першим настуканим стоять: раніше за них він не стане", () => {
    const v = vocal(LINES);
    expect(take(v, 2, [48]).slice(0, 3)).toEqual(["Бо@0-144", "же@144-156", "мій@156-252"]);
  });

  it("ноти й розспіви лишаються у своїх складах", () => {
    const v = vocal([{ chords: "|C  |G |", words: " Боже" }]);
    v.edit((s) => setVocalNote(s, v.lines()[0][0], 60));
    v.edit((s) => splitVocalStep(s, v.lines()[0][0]));
    expect(take(v, 0, [192, 288])).toEqual(["Бо@192-240", "~@240-288", "же@288-384"]);
    expect(v.lines().flat().map((s) => s.midi)).toEqual([60, 60, null]);
  });

  it("складу, який хтось стер під час запису, вже немає — решта стає, де настукали", () => {
    const v = vocal(LINES);
    const taps = v.lines()[0].map((s, i) => ({ key: s.key, at: i * 96 }));
    v.sheet(1, "      мій");
    undoable(v.A, () => placeTaps(v.A, taps));
    expect(sung(v).slice(0, 2)).toEqual(["мій@192-288", expect.stringMatching(/^Сла@768-/)]);
  });

  it("тап прилипає до сітки від риски такту; швидше за крок — до дрібнішої", () => {
    const v = vocal(LINES);
    const bars = vocalBars(v.A, v.lines(), TS, null);
    expect(tapTick(bars, { i: 1, time: 100 }, 48, -1)).toBe(384 + 96);
    expect(tapTick(bars, { i: 1, time: 110 }, 96, 480)).toBe(480 + 24); // на 1/4 і 1/8 — там, де вже стоїть попередній
    expect(tapTick(bars, { i: 1, time: 97 }, 24, 480)).toBe(480 + 12);
    expect(tapTick(bars, { i: 0, time: 380 }, 24, -1)).toBe(384); // риска — теж поділка
  });

  it("чернетка: склад видно там, де він звучить, хоч його рядок уже скінчився", () => {
    const v = vocal(LINES);
    const flat = v.lines().flat();
    const lines = tappedVocal(v.at(v.A), [{ key: flat[1].key, at: 720 }, { key: flat[2].key, at: 816 }]);
    const bars = vocalBars(v.A, lines, TS, null).map((b) => b.view.syllables.map((s) => `${s.text}@${s.from}`));
    expect(bars[2].slice(0, 3)).toEqual(["же@0", "мій@48", "Сла@72"]);
  });

  it("під час запису звучать акорди й долі, а партія мовчить", () => {
    const v = vocal(LINES);
    const [plan, full] = [takePlan(v.A, v.id, 0)!, vocalPlan(v.A, v.id, 0)!];
    expect(plan.hits.map((h) => h.kind)).toEqual(["chord", "chord"]);
    expect([plan.length, plan.beats]).toEqual([full.length, full.beats]);
  });
});
