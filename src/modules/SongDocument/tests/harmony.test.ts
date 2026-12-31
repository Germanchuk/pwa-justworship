import { describe, expect, it } from "vitest";
import {
  addLane,
  linesOf,
  removeVocalExtra,
  setVocalNote,
  setVocalSilent,
  shiftVocals,
  splitVocalStep,
  undo,
  undoable,
  vocalLines,
  vocalStepsOf,
  type LineInit,
  type Song,
  type VocalStep,
} from "../model";
import { melodiesFor, singPart, sungSections, usualSections, VOICE_PARTS, voiceTask, writeVoice } from "../harmony/buildVoice";
import { harmonize, misfits, scaleOf, type LeadNote, type Range } from "../harmony/harmonize";
import { vocalBars } from "../editor/vocal/bars";
import { vocalPlan } from "../playback/timeline";
import { makePair } from "./harness";

const [C, F, G, AM] = [[0, 4, 7], [5, 9, 0], [7, 11, 2], [9, 0, 4]];
const HIGH: Range = { side: 1, lo: 55, hi: 72 };
const LOW: Range = { side: -1, lo: 48, hi: 67 };
const Q = 96;

/** Мелодія підряд: `[нота, скільки тягнеться, акорд]`; долі — чверті. */
function tune(notes: readonly (readonly [number, number, number[]])[], more: Partial<LeadNote>[] = []): LeadNote[] {
  let at = 0;
  return notes.map(([midi, length, pcs], i) => {
    const from = at;
    at += length;
    return { midi, from, to: at, strong: from % Q === 0, breath: i === 0, chords: [{ pcs, from, to: at }], others: [], fixed: null, ...more[i] };
  });
}
const sing = (notes: LeadNote[], range = HIGH) => harmonize(notes, scaleOf(notes, 0), range);

describe("другий голос до мелодії (SONG-213)", () => {
  it("на долях — звуки акорду, вище чи нижче мелодії, у діапазоні", () => {
    const notes = tune([[64, Q, C], [65, Q, F], [67, Q, C], [65, Q, G], [64, 2 * Q, AM], [62, 2 * Q, G], [60, 4 * Q, C]]);
    for (const range of [HIGH, LOW]) {
      sing(notes, range).forEach((midi, i) => {
        expect(notes[i].chords[0].pcs).toContain(midi % 12);
        expect(Math.sign(midi! - notes[i].midi)).toBe(range.side);
        expect(midi! >= range.lo && midi! <= range.hi).toBe(true);
      });
    }
  });

  it("мелодія проходить короткими нотами — голос стоїть; рушила довгими — йде з нею", () => {
    const passing = sing(tune([[64, 2 * Q, C], [65, 24, C], [64, 24, C], [62, 24, C], [64, 2 * Q, C]]));
    expect(new Set(passing).size).toBe(1);
    const walking = tune([[60, 2 * Q, C], [65, 2 * Q, F], [67, 2 * Q, C]]);
    const voice = sing(walking);
    expect(voice[2]! > voice[0]!).toBe(true);
  });

  it("гама — з мелодії й акордів: помилкова тональність у шапці її не збиває", () => {
    const notes = tune([[62, Q, G], [66, Q, [2, 6, 9]], [67, Q, G], [71, Q, G]]);
    expect([...scaleOf(notes, 5)].sort((a, b) => a - b)).toEqual([...scaleOf(notes, 7)].sort((a, b) => a - b));
    expect(scaleOf(notes, 5).has(6)).toBe(true);
    expect(scaleOf(notes, 5).has(5)).toBe(false);
  });

  it("нота людини стоїть, а решта будується навколо неї", () => {
    const plain = [[64, Q, C], [64, Q, C], [64, Q, C]] as const;
    expect(sing(tune(plain.map((n) => [...n] as [number, number, number[]]), [{}, { fixed: 72 }, {}]))[1]).toBe(72);
  });

  it("третій голос бере звук, якого бракує, а не дублює другий", () => {
    const notes = tune([[64, 2 * Q, C], [65, 2 * Q, F], [64, 2 * Q, C]]);
    const high = sing(notes);
    const low = sing(notes.map((n, i) => ({ ...n, others: [high[i]!] })), LOW);
    notes.forEach((n, i) => expect(new Set([n.midi % 12, high[i]! % 12, low[i]! % 12]).size).toBe(3));
  });

  it("по свій бік мелодії місця немає — звук акорду в діапазоні, а решта партії як була", () => {
    const notes = tune([[64, Q, C], [84, Q, C], [64, Q, C]]);
    const voice = sing(notes);
    expect(voice[1]! >= HIGH.lo && voice[1]! <= HIGH.hi && C.includes(voice[1]! % 12)).toBe(true);
    expect([voice[0], voice[2]].every((m) => m! > 64)).toBe(true);
    expect(misfits(notes, voice, HIGH)).toEqual({ high: 0, low: 0, unison: 0, across: 1 });
  });

  it("незручні ноти рахуються окремо, а ноти людини — ні", () => {
    const notes = tune([[64, Q, C], [64, Q, C], [64, Q, C], [64, Q, C], [64, Q, C]], [{}, {}, {}, {}, { fixed: 90 }]);
    expect(misfits(notes, [74, 54, 64, 60, 90], HIGH)).toEqual({ high: 1, low: 1, unison: 1, across: 2 });
    expect(misfits(notes, [67, 67, 67, 67, 90], HIGH)).toEqual({ high: 0, low: 0, unison: 0, across: 0 });
  });
});

const SEED: LineInit[] = [
  { words: "/Куплет" },
  { chords: "| C . . . | F . . . |", words: "Не_бе_са" },
  { words: "/Приспів" },
  { chords: "| G . . . | C . . . |", words: "Ти най_ве_лич_ні_ший" },
];

/** Пісня з мелодією в обох частинах і порожнім другим голосом. */
function twoVoices() {
  const net = makePair(SEED);
  const song = net.A;
  let [melody, voice] = ["", ""];
  undoable(song, () => void (melody = addLane(song, "vocal", linesOf(song))));
  const steps = (id: string, of: Song = song) => vocalStepsOf(of.doc, id)!;
  const read = (id: string, of: Song = song) => vocalLines(steps(id, of));
  [60, 62, 64].forEach((midi, i) => undoable(song, () => setVocalNote(steps(melody), read(melody)[1][i], midi)));
  [62, 62, 64, 65, 64, 60].forEach((midi, i) => undoable(song, () => setVocalNote(steps(melody), read(melody)[3][i], midi)));
  undoable(song, () => void (voice = addLane(song, "vocal", linesOf(song))));
  const build = (lines: number[], part = "womanHigh") =>
    undoable(song, () => {
      const task = voiceTask(song, voice, melody, new Set(lines));
      writeVoice(steps(voice), task, singPart(task, VOICE_PARTS.find((p) => p.id === part)!).sung);
    });
  const notes = (ln: number) => read(voice)[ln].map((s) => (s.silent ? "–" : s.midi));
  return { ...net, song, melody, voice, steps, read, build, notes };
}

describe("побудувати голос у пісні (SONG-213)", () => {
  it("вибрані частини співають, решта мовчить; одним кроком скасування", () => {
    const v = twoVoices();
    v.build([3]);
    expect(v.notes(1)).toEqual(["–", "–", "–"]);
    expect(v.notes(3).every((m) => typeof m === "number")).toBe(true);
    expect(v.read(v.voice).flat().every((s) => s.built)).toBe(true);
    expect(v.read(v.voice, v.B)).toEqual(v.read(v.voice));
    undo(v.song);
    expect(v.read(v.voice).flat().some((s) => s.silent || s.midi !== null)).toBe(false);
  });

  it("мелодії й часу складів не міняє", () => {
    const v = twoVoices();
    const before = v.read(v.melody);
    v.build([1, 3], "manLow");
    expect(v.read(v.melody)).toEqual(before);
    expect(v.read(v.voice).flat().map((s) => [s.key, s.from, s.to])).toEqual(before.flat().map((s) => [s.key, s.from, s.to]));
  });

  it("перебудова лишає ноти людини, а вдруге нічого не пише", () => {
    const v = twoVoices();
    v.build([1, 3]);
    undoable(v.song, () => setVocalNote(v.steps(v.voice), v.read(v.voice)[3][2], 72));
    undoable(v.song, () => setVocalSilent(v.steps(v.voice), v.read(v.voice)[1][0], true));
    expect(v.read(v.voice)[3][2].built).toBe(false);
    v.build([3], "octaveUp");
    expect(v.notes(3)).toEqual([74, 74, 72, 77, 76, 72]);
    expect(v.notes(1)).toEqual(["–", "–", "–"]);
    // Мовчання, яке поставила людина, перебудова не заповнює; побудоване — так.
    v.build([1, 3], "octaveUp");
    expect(v.notes(1)).toEqual(["–", 74, 76]);
    let updates = 0;
    v.song.doc.on("update", () => updates++);
    v.build([1, 3], "octaveUp");
    expect(updates).toBe(0);
  });

  it("розспіви — з мелодії; прибраний руками перебудова не повертає", () => {
    const v = twoVoices();
    const last = () => v.read(v.melody)[3][5];
    let added = "";
    undoable(v.song, () => void (added = splitVocalStep(v.steps(v.melody), last())!));
    undoable(v.song, () => setVocalNote(v.steps(v.melody), v.read(v.melody)[3][6], 64));
    v.build([3], "octaveUp");
    expect(v.notes(3).slice(5)).toEqual([72, 76]);
    undoable(v.song, () => removeVocalExtra(v.steps(v.voice), added));
    v.build([3], "octaveUp");
    expect(v.notes(3).slice(5)).toEqual([72]);
  });

  it("пропонує мелодію людини, частини з мелодією, а типово — приспів; перебудова — ті, що вже співають", () => {
    const v = twoVoices();
    const sections = sungSections(v.song, v.melody);
    expect(sections).toEqual([{ ln: 0, name: "Куплет", lines: [1] }, { ln: 2, name: "Приспів", lines: [3] }]);
    expect(melodiesFor(v.song, v.voice).map((l) => l.id)).toEqual([v.melody]);
    expect(melodiesFor(v.song, v.melody)).toEqual([]);
    expect(usualSections(v.song, v.voice, sections).map((s) => s.name)).toEqual(["Приспів"]);
    v.build([1]);
    expect(usualSections(v.song, v.voice, sections).map((s) => s.name)).toEqual(["Куплет"]);
  });

  it("транспонування несе голос і його позначки", () => {
    const v = twoVoices();
    v.build([3], "octaveUp");
    undoable(v.song, () => shiftVocals(v.song, 2));
    expect([v.notes(1), v.notes(3)]).toEqual([["–", "–", "–"], [76, 76, 78, 79, 78, 74]]);
    expect(v.read(v.voice).flat().every((s) => s.built)).toBe(true);
  });
});

describe("мовчання (SONG-212) і голоси разом (PLAY-76, SONG-214)", () => {
  const voices = (v: ReturnType<typeof twoVoices>, open: string, ln: number) =>
    vocalPlan(v.song, open, ln)!.hits.flatMap((h) => (h.kind === "voice" ? [{ lane: h.lane, back: !!h.back, open: h.midi === null }] : []));

  it("нота знімає мовчання, а мовчання — ноту", () => {
    const v = twoVoices();
    const step = (): VocalStep => v.read(v.voice)[1][0];
    undoable(v.song, () => setVocalSilent(v.steps(v.voice), step(), true));
    expect(step()).toMatchObject({ silent: true, midi: null });
    undoable(v.song, () => setVocalNote(v.steps(v.voice), step(), 67));
    expect(step()).toMatchObject({ silent: false, midi: 67 });
    undoable(v.song, () => setVocalSilent(v.steps(v.voice), step(), true));
    undoable(v.song, () => setVocalSilent(v.steps(v.voice), step(), false));
    expect(step()).toMatchObject({ silent: false, midi: null });
    expect(v.steps(v.voice).has(step().key)).toBe(false);
  });

  it("▶ — усі голоси: відкритий цілком, решта лише записаними нотами", () => {
    const v = twoVoices();
    // Другий ще порожній: з мелодії його не чути, а з нього самого мелодія — позаду.
    expect(voices(v, v.melody, 1)).toEqual(Array(3).fill({ lane: v.melody, back: false, open: false }));
    expect(voices(v, v.voice, 1).filter((h) => !h.back)).toEqual(Array(3).fill({ lane: v.voice, back: false, open: true }));
    expect(voices(v, v.voice, 1).filter((h) => h.back)).toHaveLength(3);
    v.build([3]);
    expect(voices(v, v.voice, 1).every((h) => h.back)).toBe(true); // куплет другий мовчить
    expect(voices(v, v.melody, 3).filter((h) => h.back).length).toBeGreaterThan(0);
  });

  it("у сітці — ноти інших голосів; порожні й мовчазні склади блідо не видно", () => {
    const v = twoVoices();
    v.build([3]);
    const bars = (open: string, other: string) => vocalBars(v.song, v.read(open), "4/4", null, [v.read(other)]).map((b) => b.view);
    expect(bars(v.melody, v.voice)[0].others).toEqual([]);
    expect(bars(v.voice, v.melody)[0].others.map((n) => n.midi)).toContain(60);
    expect(bars(v.voice, v.melody)[0].syllables.every((s) => s.silent)).toBe(true);
  });
});
