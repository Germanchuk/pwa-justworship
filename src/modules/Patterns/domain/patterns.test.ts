import { describe, expect, it } from "vitest";
import { draftFrom, type Pattern, type PatternNote, type SongBar } from "./pattern";
import { barKey, indexPatterns, matchLabel, recognize, samePattern } from "./recognize";

const BAR = 384; // 4/4
const hit = (time: number, line = 0): PatternNote => ({ time, line, value: "o" });
const bar = (...notes: PatternNote[]): SongBar => ({ ticks: BAR, notes });

const kick4 = [0, 96, 192, 288].map((t) => hit(t));
const kick8 = [0, 48, 96, 144, 192, 240, 288, 336].map((t) => hit(t));
const fill = [0, 24, 48].map((t) => hit(t, 1));

const pattern = (id: number, name: string, ...bars: PatternNote[][]): Pattern => ({ id, name, instrument: "cajon", timeSignature: "4/4", bars: bars.map((notes) => ({ notes })) });
const labels = (patterns: Pattern[], bars: SongBar[]) => recognize(indexPatterns(patterns), bars.map((b) => barKey("cajon", b))).map((m) => m && matchLabel(m));

describe("впізнавання патернів (PAT-4, PAT-5)", () => {
  it("такт з тим самим ритмом підписаний, решта — ні", () => {
    expect(labels([pattern(1, "Бочка 4", kick4)], [bar(...kick4), bar(...kick8), bar(), bar(...kick4)])).toEqual(["Бочка 4", null, null, "Бочка 4"]);
  });

  it("порядок запису й місце удару в клітинці 1/32 не важать, зайвий удар — важить", () => {
    const p = [pattern(1, "Бочка 4", kick4)];
    expect(labels(p, [bar(...[...kick4].reverse())])).toEqual(["Бочка 4"]);
    expect(labels(p, [bar(hit(5), hit(96), hit(192), hit(288))])).toEqual(["Бочка 4"]);
    expect(labels(p, [bar(...kick4, hit(24, 2))])).toEqual([null]);
    expect(labels(p, [bar(...kick4.map((n) => ({ ...n, line: 1 })))])).toEqual([null]);
  });

  it("той самий ритм у такті іншої довжини — не він", () => {
    expect(labels([pattern(1, "Бочка", [hit(0)])], [{ ticks: 288, notes: [hit(0)] }])).toEqual([null]);
  });

  it("патерн на кілька тактів — лише всіма поспіль; довший переважає коротший", () => {
    const p = [pattern(1, "Бочка 4", kick4), pattern(2, "Зі збивкою", kick4, fill)];
    expect(labels(p, [bar(...kick4), bar(...kick4), bar(...fill), bar(...fill), bar(...kick4)])).toEqual(["Бочка 4", "Зі збивкою · 1/2", "Зі збивкою · 2/2", null, "Бочка 4"]);
  });

  it("порожній такт — частина патерна, але сам нічого не значить", () => {
    const p = [pattern(1, "Удар і тиша", [hit(0)], [])];
    expect(labels(p, [bar(), bar(hit(0)), bar(), bar()])).toEqual([null, "Удар і тиша · 1/2", "Удар і тиша · 2/2", null]);
  });

  it("два однакові — підписує старіший", () => {
    expect(labels([pattern(1, "Перший", kick4), pattern(2, "Другий", kick4)], [bar(...kick4)])).toEqual(["Перший"]);
  });
});

describe("новий патерн з тактів (PAT-2)", () => {
  const draft = (...bars: SongBar[]) => draftFrom("cajon", "4/4", BAR, bars);

  it("збережений патерн упізнає такти, з яких зроблений", () => {
    const from = [bar(hit(101, 3), hit(0)), bar(...fill)];
    const made = draft(...from);
    if ("problem" in made) throw new Error(made.problem);
    expect(made.bars[0].notes).toEqual([hit(0), hit(96, 3)]);
    expect(labels([{ ...made, id: 1, name: "Мій" }], from)).toEqual(["Мій · 1/2", "Мій · 2/2"]);
  });

  it("неповний такт, порожні й задовгі — не патерн", () => {
    expect(draft({ ticks: 192, notes: [hit(0)] })).toHaveProperty("problem");
    expect(draft(bar(), bar())).toHaveProperty("problem");
    expect(draft(...Array.from({ length: 17 }, () => bar(hit(0))))).toHaveProperty("problem");
  });

  it("такий самий у бібліотеці — знайдено; лише початок довшого — ні", () => {
    const index = indexPatterns([pattern(1, "Зі збивкою", kick4, fill), pattern(2, "Бочка 8", kick8)]);
    const made = (notes: PatternNote[]) => ({ instrument: "cajon" as const, timeSignature: "4/4", bars: [{ notes }] });
    expect(samePattern(index, made(kick8))?.name).toBe("Бочка 8");
    expect(samePattern(index, made(kick4))).toBeNull();
  });
});

it("гітара: удар униз, угору й щипок струни — різні патерни (PAT-10)", () => {
  const beat = (line: number) => [0, 96, 192, 288].map((t) => hit(t, line));
  const guitar = [6, 7, 5].map((line, i): Pattern => ({ ...pattern(i, ["Вниз", "Вгору", "Шоста"][i], beat(line)), instrument: "guitar" }));
  const found = recognize(indexPatterns(guitar), [beat(5), beat(7), beat(6), beat(8)].map((notes) => barKey("guitar", bar(...notes))));
  expect(found.map((m) => m && matchLabel(m))).toEqual(["Шоста", "Вгору", "Вниз", null]);
});

it("велика бібліотека й довга пісня — мілісекунди (PAT-4)", () => {
  const rnd = (n: number) => Array.from({ length: 12 }, (_, i) => hit(((n * 7 + i * i * 5) % 32) * 12, (n + i) % 5));
  const patterns = Array.from({ length: 500 }, (_, n) => pattern(n, `П${n}`, rnd(n)));
  const index = indexPatterns(patterns);
  const bars = Array.from({ length: 300 }, (_, n) => bar(...rnd(n)));
  const t = performance.now();
  const found = recognize(index, bars.map((b) => barKey("cajon", b)));
  expect(performance.now() - t).toBeLessThan(50);
  expect(found.every(Boolean)).toBe(true);
});
