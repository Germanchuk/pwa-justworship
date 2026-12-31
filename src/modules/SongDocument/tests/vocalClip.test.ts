/** Копіювання партії вокалу (`SONG-215`): частина в частину, рядок у рядок, склад у склад — ноти й час. */
import { describe, expect, it } from "vitest";
import {
  addLane,
  clipSize,
  copyVocal,
  lineStarts,
  linesOf,
  partsOf,
  pasteVocal,
  setVocalNote,
  setVocalSilent,
  splitVocalStep,
  sungLines,
  textLines,
  toggleBorder,
  undo,
  undoable,
  vocalEdit,
  vocalLines,
  vocalStepsOf,
  type LineInit,
  type VocalStep,
} from "../model";
import { vocalBars } from "../editor/vocal/bars";
import { change, makePair } from "./harness";

function vocal(seed: LineInit[]) {
  const net = makePair(seed);
  const lane = () => {
    let id = "";
    undoable(net.A, () => void (id = addLane(net.A, "vocal", linesOf(net.A))));
    return id;
  };
  const id = lane();
  const at = (of = id, song = net.A) => vocalStepsOf(song.doc, of)!;
  const lines = (of = id, song = net.A) => vocalLines(at(of, song));
  const edit = (fn: (steps: ReturnType<typeof at>) => void) => undoable(net.A, () => fn(at()));
  /** Склади рядка: текст, тік пісні, довжина, нота. */
  const show = (ln: number, of = id, song = net.A) =>
    lines(of, song)[ln].map((s) => `${s.extra ? "~" : s.text}@${lineStarts(song)[ln] + s.from}+${s.to - s.from}${s.silent ? ":–" : s.midi === null ? "" : `:${s.midi}`}`);
  /** Дати складам рядка ноти від `midi` вгору. */
  const sing = (ln: number, midi: number) => edit((st) => lines()[ln].forEach((s, i) => setVocalNote(st, s, midi + i)));
  /** Скопіювати рядки `from` і вставити від складу `i` рядка `to`. */
  const copy = (...lns: number[]) => copyVocal(at(), new Set(lns.flatMap((ln) => lines()[ln].filter((s) => !s.extra).map((s) => s.key))));
  const paste = (clip: ReturnType<typeof copy>, to: number, i = 0, of = id) => {
    let first: string | null = null;
    undoable(net.A, () => (first = pasteVocal(at(of), clip, lines(of)[to][i].key)));
    return first;
  };
  /** Слова Аркуша: відступи на початку рядків ставлять акорди (`SONG-196`). */
  const words = () => textLines(net.A).flatMap(({ text }) => (text.includes("|") ? [] : [text.trim()]));
  const step = (ln: number, i: number): VocalStep => lines()[ln][i];
  return { ...net, id, at, lines, show, edit, sing, copy, paste, step, words, lane };
}

const CHORUS: LineInit[] = [
  { chords: "| C . . . | F . . . |", words: "Свят наш Господь" },
  { chords: "| G . . . | C . . . |", words: "у славі Він" },
];
const SONG: LineInit[] = [{ words: "/Приспів" }, ...CHORUS, { words: "/Куплет" }, { chords: "| Am . . . | F . . . |", words: "Ти мій Бог" }, { words: "/Приспів" }, ...CHORUS];
/** Скільки тіків від першого приспіву до другого: два рядки приспіву й куплет. */
const FAR = 768 * 3;
const moved = (shown: string[], by: number) => shown.map((s) => s.replace(/@(-?\d+)/, (_, t) => `@${Number(t) + by}`));

describe("копіювання партії вокалу (SONG-215)", () => {
  it("другий приспів звучить точно як перший: ноти, час, довжини, розспів і мовчання; решта пісні — як була", () => {
    const v = vocal(SONG);
    [1, 2].forEach((ln) => v.sing(ln, 60));
    v.edit((st) => vocalEdit(st, v.step(1, 1), { from: 144 })?.write());
    v.edit((st) => vocalEdit(st, v.step(1, 3), { to: v.step(1, 3).to - 96 })?.write());
    v.edit((st) => void splitVocalStep(st, v.step(2, 1)));
    v.edit((st) => setVocalSilent(st, v.step(2, 0), true));
    const [verse, words] = [v.show(4), v.words()];
    const clip = v.copy(1, 2);
    expect(clipSize(clip)).toBe([1, 2].reduce((sum, ln) => sum + v.lines()[ln].filter((s) => !s.extra).length, 0));
    expect(v.paste(clip, 6)).toBe(v.step(6, 0).key);
    expect([v.show(6), v.show(7)]).toEqual([moved(v.show(1), FAR), moved(v.show(2), FAR)]);
    expect([v.show(4), v.words()]).toEqual([verse, words]);
  });

  it("вставка — один крок undo, і гурт бачить те саме", () => {
    const v = vocal(SONG);
    [1, 2].forEach((ln) => v.sing(ln, 60));
    v.edit((st) => vocalEdit(st, v.step(1, 1), { from: 144 })?.write());
    const was = [6, 7].map((ln) => v.show(ln));
    const sheet = textLines(v.A).map((t) => t.text);
    v.paste(v.copy(1, 2), 6);
    expect([6, 7].map((ln) => v.show(ln, v.id, v.B))).toEqual([6, 7].map((ln) => v.show(ln)));
    undo(v.A);
    expect([[6, 7].map((ln) => v.show(ln)), textLines(v.A).map((t) => t.text)]).toEqual([was, sheet]);
  });

  it("слова ті самі, а рядки й поділ на склади інші — усе одно склад у склад", () => {
    const v = vocal([
      { words: "/Приспів" },
      ...CHORUS,
      { words: "/Приспів" },
      { chords: "| C . . . | F . . . | G . . . | C . . . |", words: "Свят наш Господь у славі Він" },
    ]);
    // «Господь» у першому приспіві — одним складом.
    undoable(v.A, () => void toggleBorder(v.A, 1, "Свят наш Гос".length));
    expect(v.lines()[1].map((s) => s.text)).toEqual(["Свят", "наш", "Господь"]);
    [1, 2].forEach((ln) => v.sing(ln, 60));
    v.paste(v.copy(1, 2), 4);
    expect(v.show(4)).toEqual(moved([...v.show(1), ...v.show(2)], 768 * 2));
  });

  it("інші слова — рядок у рядок: зайві ноти не вставляються, зайві склади лишаються, якими були", () => {
    const v = vocal([
      { words: "/Куплет" },
      { chords: "| C . . . | F . . . |", words: "Ти мій Бог" },
      { chords: "| G . . . | C . . . |", words: "я твій син" },
      { words: "/Куплет" },
      { chords: "| C . . . | F . . . |", words: "Він наш" },
      { chords: "| G . . . | C . . . |", words: "ми всі йдем вслід" },
    ]);
    [1, 2].forEach((ln) => v.sing(ln, 60));
    const last = v.show(5)[3];
    v.paste(v.copy(1, 2), 4);
    const notes = (ln: number) => v.lines()[ln].map((s) => s.midi);
    expect([notes(4), notes(5)]).toEqual([[60, 61], [60, 61, 62, null]]);
    expect(v.show(4)).toEqual(moved(v.show(1).slice(0, 2), 768 * 2).map((s, i) => s.replace(/^[^@]+/, ["Він", "наш"][i])));
    expect(v.show(5)[3]).toBe(last);
  });

  it("частина складів — від вибраного: те саме місце такту, а перед ним нічого не рухається", () => {
    const v = vocal(SONG);
    v.sing(1, 60);
    const [before, clip] = [v.show(6), copyVocal(v.at(), new Set(v.lines()[1].slice(2).map((s) => s.key)))];
    expect(clipSize(clip)).toBe(2);
    expect(v.paste(clip, 6, 2)).toBe(v.step(6, 2).key);
    expect(v.show(6)).toEqual([...before.slice(0, 2), ...moved(v.show(1).slice(2), FAR)]);
  });

  it("кілька частин: з початку частини — частина в частину, а з середини — рядки поспіль", () => {
    const lines = (...words: string[]) => words.map((w): LineInit => ({ chords: "| C . . . | F . . . |", words: w }));
    const v = vocal([
      { words: "/Куплет" }, ...lines("Ти мій Бог"),
      { words: "/Приспів" }, ...lines("Свят наш Господь"),
      { words: "/Куплет" }, ...lines("Він мій Цар", "я вже твій"),
      { words: "/Приспів" }, ...lines("Свят наш Господь"),
      { words: "/Кінець" }, ...lines("А мінь"),
    ]);
    [1, 3].forEach((ln) => v.sing(ln, 60 + ln));
    const notes = () => v.lines().map((line) => line.map((s) => s.midi));
    const none = [null, null, null];
    // Другий куплет довший — приспів усе одно стає в приспів.
    v.paste(v.copy(1, 3), 5);
    expect(notes().slice(5, 9)).toEqual([[61, 62, 63], none, [], [63, 64, 65, 66]]);
    undo(v.A);
    // З останнього складу куплета: у наступну частину нічого не перестрибує.
    const tail = copyVocal(v.at(), new Set([v.step(1, 2).key, v.step(3, 0).key, v.step(3, 1).key]));
    v.paste(tail, 5, 1);
    expect(notes().slice(5, 9)).toEqual([[null, 63, null], [63, 64, null], [], [null, null, null, null]]);
  });

  it("в іншу пісню вставляється так само", () => {
    const [from, to] = [vocal(SONG), vocal(SONG)];
    from.sing(1, 60);
    const before = to.show(2);
    undoable(to.A, () => void pasteVocal(to.at(), from.copy(1), to.step(1, 0).key));
    expect(to.show(1)).toEqual(from.show(1));
    expect(to.show(2)).toEqual(before);
  });

  it("затакт: склад перед рискою стає перед рискою й там", () => {
    const v = vocal(SONG);
    v.sing(1, 60);
    v.sing(6, 50);
    // Другий приспів починають раніше, ніж риска його такту.
    v.edit((st) => vocalEdit(st, v.step(6, 0), { from: -96 })?.write());
    expect(v.show(6)[0]).toMatch(/^Свят@2208/);
    const clip = v.copy(6, 7);
    v.paste(clip, 6); // саме в себе — нічого не міняє
    const same = v.show(6);
    expect(same[0]).toMatch(/^Свят@2208/);
    v.paste(v.copy(1, 2), 6);
    expect(v.show(6)).toEqual(moved(v.show(1), FAR));
  });

  it("в інший голос — самі ноти: час у голосів спільний; порожнє скопійоване стирає ноту", () => {
    const v = vocal(SONG);
    [1, 2].forEach((ln) => v.sing(ln, 60));
    v.edit((st) => setVocalNote(st, v.step(1, 1), null));
    const second = v.lane();
    undoable(v.A, () => setVocalNote(v.at(second), v.lines(second)[1][1], 70));
    const clip = v.copy(1, 2);
    v.paste(clip, 1, 0, second);
    expect([v.show(1, second), v.show(2, second)]).toEqual([v.show(1), v.show(2)]);
  });

  it("складу, від якого вставляти, вже немає — нічого не робить", () => {
    const v = vocal(SONG);
    v.sing(1, 60);
    const clip = v.copy(1);
    const was = v.lines();
    let first: string | null = "";
    change(v.A, () => (first = pasteVocal(v.at(), clip, "немає")));
    expect([first, v.lines()]).toEqual([null, was]);
  });

  it("частини пісні й виділене — у тактах: затакт належить своїй частині", () => {
    const v = vocal(SONG);
    expect(partsOf(v.A)).toEqual([1, 1, 1, 2, 2, 3, 3, 3]);
    const bars = vocalBars(v.A, v.lines(), "4/4", null, [], { from: 768 - 96, to: 768 + 384 });
    expect(bars.map((b) => b.part).filter((p) => p !== null)).toEqual([1, 2, 3]);
    expect(bars.map((b) => b.view.zone).slice(0, 4)).toEqual([null, { from: 288, to: 384 }, { from: 0, to: 384 }, null]);
    // Частина без слів: назву видно, а виділяти нічого.
    const intro = vocal([{ words: "/Вступ" }, { chords: "| C |" }, ...SONG]);
    expect(vocalBars(intro.A, intro.lines(), "4/4", null).slice(0, 2).map((b) => [b.view.section, b.part])).toEqual([["Вступ", null], ["Приспів", 2]]);
    expect(sungLines(intro.A)[1].steps).toEqual([]);
  });
});
