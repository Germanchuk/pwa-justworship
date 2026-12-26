import { describe, expect, it } from "vitest";
import {
  addLane,
  layout,
  linesOf,
  mergeLine,
  missingSlots,
  moveVocalStep,
  redo,
  removeVocalExtra,
  resetVocalTime,
  setVocalNote,
  shiftVocals,
  splitLine,
  splitVocalStep,
  stretchVocalStep,
  undo,
  undoable,
  untimedLines,
  vocalLines,
  vocalStepsOf,
  type LineInit,
  type Song,
} from "../model";
import { vocalBars } from "../editor/vocal/bars";
import { vocalPlan } from "../playback/timeline";
import { makePair, change } from "./harness";

const TS = "4/4";
const SEED: LineInit[] = [
  { chords: "| Am . . . | F . . . |", words: "Небеса" },
  { words: "без тактів" },
  { chords: "| C | G |", words: "Ти найвеличніший, Господь" },
];

function vocal(seed = SEED) {
  const net = makePair(seed);
  let id = "";
  undoable(net.A, () => (id = addLane(net.A, "vocal", linesOf(net.A))));
  const at = (song: Song) => vocalStepsOf(song.doc, id)!;
  const lines = (song: Song = net.A) => vocalLines(at(song), TS);
  const show = (ln: number, song: Song = net.A) => lines(song)[ln].map((s) => `${s.text || "~"}@${s.from}-${s.to}${s.midi === null ? "" : `:${s.midi}`}`);
  const edit = (fn: (steps: ReturnType<typeof at>) => void) => undoable(net.A, () => fn(at(net.A)));
  return { ...net, id, at, lines, show, edit };
}

describe("вокал: час з аркуша (SONG-182)", () => {
  it("вужчі за акорди — стовпчиками під ними, ширші — пропорційно; на сітці й за зростанням", () => {
    const v = vocal();
    // «Небеса» стоїть під «| Am .» — перша доля й початок другої.
    expect(v.show(0)).toEqual(["Не@0-48", "бе@48-96", "са@96-480"]);
    const wide = v.lines()[2];
    expect(wide.map((s) => s.text)).toEqual(["Ти", "най", "ве", "лич", "ні", "ший", "Гос", "подь"]);
    expect(wide[0].from).toBe(0);
    wide.forEach((s, i) => {
      expect(s.from % 24).toBe(0);
      expect(s.to).toBe(Math.min(wide[i + 1]?.from ?? 768, s.from + 384));
    });
  });

  it("рядок без тактів кроків не має — їх рахує підказка", () => {
    const v = vocal();
    expect(v.lines()[1]).toEqual([]);
    expect(untimedLines(v.A, TS)).toBe(1);
  });

  it("`___` в аркуші зсуває склад", () => {
    const v = vocal([{ chords: "| Am . . . | F . . . |", words: "Не________беса" }]);
    expect(v.lines()[0][1]).toMatchObject({ text: "бе", from: 336 }); // стовпчик 10 — між останньою крапкою такту й «F»
  });

  it("склад рівно під акордом починається з ним", () => {
    const v = vocal([{ chords: "| Am . . . | F . . . |", words: "Небе_________са" }]);
    expect(v.lines()[0][2]).toMatchObject({ text: "са", from: 384 }); // стовпчик 13 — «F»
  });

  it("багато складів у короткому такті влазять у рядок", () => {
    const v = vocal([{ chords: "| C |", words: "а о у е и і а о у е и і а о у е и і а о у е и і а о у е и і а о у е и і а о у е и і" }]);
    const steps = v.lines()[0];
    steps.forEach((s) => expect(s.to).toBeGreaterThan(s.from));
    expect(steps[steps.length - 1].to).toBe(384);
  });
});

describe("вокал: правка кроку (SONG-183, SONG-184)", () => {
  it("склад рухається сіткою, решта стоїть; упирається в сусіда", () => {
    const v = vocal();
    v.edit((s) => moveVocalStep(s, v.lines()[0], 1, 768, 24, 1));
    expect(v.show(0)).toEqual(["Не@0-72", "бе@72-96", "са@96-480"]);
    v.edit((s) => moveVocalStep(s, v.lines()[0], 1, 768, 48, 1));
    expect(v.show(0)[1]).toBe("бе@84-96"); // далі — «са»
    v.edit((s) => moveVocalStep(s, v.lines()[0], 0, 768, 48, -1));
    expect(v.show(0)[0]).toBe("Не@0-84");
  });

  it("свій час рядка не йде за аркушем, повернутий — іде", () => {
    const v = vocal();
    v.edit((s) => moveVocalStep(s, v.lines()[0], 2, 768, 48, 1));
    expect(v.show(0)[2]).toBe("са@144-528");
    v.edit((s) => resetVocalTime(s, v.lines()[0]));
    expect(v.show(0)[2]).toBe("са@96-480");
  });

  it("довжина — сама не довша за цілу, далі — «довше»; не далі за наступний склад і кінець рядка", () => {
    const v = vocal();
    const stretch = (i: number, grid: number, dir: 1 | -1) => v.edit((s) => stretchVocalStep(s, v.lines()[0], i, 768, grid, dir));
    stretch(2, 48, -1);
    expect(v.show(0)[2]).toBe("са@96-432");
    stretch(2, 48, 1);
    expect(v.show(0)[2]).toBe("са@96-480");
    expect(v.at(v.A).get(v.lines()[0][2].key)?.len).toBeUndefined();
    for (let i = 0; i < 5; i++) stretch(2, 96, 1);
    expect(v.show(0)[2]).toBe("са@96-768");
    stretch(0, 48, 1);
    expect(v.show(0)[0]).toBe("Не@0-48");
  });

  it("розспів — ще нота того самого складу, теж ділиться; прибрали — склад тягнеться, як був", () => {
    const v = vocal();
    v.edit((s) => setVocalNote(s, v.lines()[0][2].key, 60));
    v.edit((s) => void splitVocalStep(s, v.lines()[0], 2));
    expect(v.show(0).slice(2)).toEqual(["са@96-288:60", "~@288-672:60"]);
    v.edit((s) => void splitVocalStep(s, v.lines()[0], 2));
    expect(v.show(0).slice(2)).toEqual(["са@96-192:60", "~@192-288:60", "~@288-672:60"]);
    v.lines()[0].filter((s) => s.extra).forEach((x) => v.edit((s) => removeVocalExtra(s, x.key)));
    expect(v.show(0)[2]).toBe("са@96-480:60");
  });
});

describe("вокал: нота тримається за склад (SONG-187, ADR-0027)", () => {
  const noted = () => {
    const v = vocal();
    v.edit((s) => v.lines()[0].forEach((x, i) => setVocalNote(s, x.key, 60 + i)));
    return v;
  };
  const notes = (v: ReturnType<typeof noted>, song: Song = v.A) => v.lines(song).flat().filter((s) => s.midi !== null).map((s) => `${s.text}:${s.midi}`);

  it("дописане поруч нот не зсуває, у другого учасника — те саме", () => {
    const v = noted();
    change(v.B, () => v.B.text.insert(layout(v.B)[0].at + 1, "О "));
    expect(notes(v)).toEqual(["Не:60", "бе:61", "са:62"]);
    expect(notes(v, v.B)).toEqual(notes(v));
  });

  it("Enter і склеювання нот не гублять", () => {
    const v = noted();
    change(v.A, () => void splitLine(v.A, { line: 1, offset: 2 }));
    change(v.A, () => void mergeLine(v.A, 2));
    expect(notes(v)).toEqual(["Не:60", "бе:61", "са:62"]);
  });

  it("стертий склад забирає ноту, скасування повертає", () => {
    const v = noted();
    undoable(v.A, () => v.A.text.delete(layout(v.A)[0].at + 3, 2));
    expect(notes(v)).toEqual(["Не:60", "са:62"]);
    undo(v.A);
    expect(notes(v)).toEqual(["Не:60", "бе:61", "са:62"]);
    expect(notes(v, v.B)).toEqual(notes(v));
    redo(v.A);
    expect(notes(v, v.B)).toEqual(["Не:60", "са:62"]);
    undo(v.A);
    expect(notes(v, v.B)).toEqual(["Не:60", "бе:61", "са:62"]);
    // Після повернення склад правиться далі тим самим записом.
    v.edit((s) => setVocalNote(s, v.lines()[0][1].key, 70));
    expect(notes(v)[1]).toBe("бе:70");
  });

  it("нова нота — один крок скасування", () => {
    const v = noted();
    v.edit((s) => setVocalNote(s, v.lines()[0][0].key, 72));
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

  it("новий голос — з ритмом першого, без його нот; далі ритм у кожного свій (SONG-186)", () => {
    const v = vocal();
    v.edit((s) => {
      moveVocalStep(s, v.lines()[0], 2, 768, 48, 1);
      setVocalNote(s, v.lines()[0][2].key, 60);
    });
    let second = "";
    undoable(v.A, () => (second = addLane(v.A, "vocal", linesOf(v.A))));
    const other = () => vocalLines(vocalStepsOf(v.A.doc, second)!, TS)[0][2];
    expect(other()).toMatchObject({ from: 144, midi: null });
    v.edit((s) => moveVocalStep(s, v.lines()[0], 2, 768, 48, 1));
    expect(v.lines()[0][2].from).toBe(192);
    expect(other().from).toBe(144);
  });
});

describe("вокал: програвання (PLAY-68)", () => {
  it("ноти складів — голосом, акорди рядка — тихо; склад без ноти мовчить, `H` звучить як `B`", () => {
    const v = vocal([{ chords: "| Am . . . | H/D# . . . |", words: "Небеса" }]);
    v.edit((s) => {
      setVocalNote(s, v.lines()[0][0].key, 69);
      setVocalNote(s, v.lines()[0][2].key, 71);
    });
    expect(vocalPlan(v.A, v.id, 0)).toEqual({
      length: 768,
      hits: [
        { tick: 0, lane: "chords", kind: "chord", name: "Am", length: 384 },
        { tick: 0, lane: v.id, kind: "voice", midi: 69, length: 48 },
        { tick: 96, lane: v.id, kind: "voice", midi: 71, length: 384 },
        { tick: 384, lane: "chords", kind: "chord", name: "B/D#", length: 384 },
      ],
    });
  });

  it("рядок без слів грає акорди, без тактів — не грає", () => {
    const v = vocal([{ chords: "| C |" }, { words: "слова" }]);
    expect(vocalPlan(v.A, v.id, 0)!.hits).toHaveLength(1);
    expect(vocalPlan(v.A, v.id, 1)).toBeNull();
  });
});

describe("вокал: такти редактора (SONG-180)", () => {
  it("склад через риску — у двох тактах; назва частини — над її першим тактом", () => {
    const v = vocal([{ words: "/Куплет" }, { chords: "| Am | F |", words: "О" }]);
    const step = v.lines()[1][0];
    v.edit((s) => stretchVocalStep(s, v.lines()[1], 0, 768, 192, 1));
    const bars = vocalBars(v.A, v.lines(), TS, step.key).map((b) => b.view);
    expect(bars.map((b) => [b.label, b.section])).toEqual([["1", "Куплет"], ["2", null]]);
    expect(bars.map((b) => b.syllables.map(({ text, from, to, starts, picked }) => ({ text, from, to, starts, picked })))).toEqual([
      [{ text: "О", from: 0, to: 384, starts: true, picked: true }],
      [{ text: "О", from: 0, to: 192, starts: false, picked: true }],
    ]);
  });

  it("такт крізь кінець рядка — один: склади обох рядків на своїх місцях (ADR-0026)", () => {
    const v = vocal([{ chords: "| C . ", words: "Ти" }, { chords: ". G |", words: "Бог" }]);
    const bars = vocalBars(v.A, v.lines(), TS, null);
    expect(bars).toHaveLength(1);
    expect(bars[0].view.chords).toEqual([{ name: "C", from: 0 }, { name: "G", from: 288 }]);
    expect(bars[0].view.syllables.map(({ text, from, to }) => [text, from, to])).toEqual([["Ти", 0, 192], ["Бог", 192, 384]]);
  });
});
