/** Голосові підказки структури (JUS-62, `SCROLL-40`–`SCROLL-43`): що сказати, де частина входить і коли звучить. */
import { describe, expect, it } from "vitest";
import { makePair } from "./harness";
import { cueLabel, cuesBetween, nameLeadBeats, partEntries } from "../autoscroll/cues";
import { startRun, timedLines, type AutoscrollRun } from "../autoscroll/run";

function song() {
  return makePair([
    { words: "/Куплет 1:" },
    { chords: "| C | G |", words: "Ти святий" }, // 2 такти
    { words: "" },
    { words: "/[BRIDGE] (x2)" },
    { chords: "| Am |", words: "Господь" }, // 1 такт
    { words: "/Приспів:" },
    { words: "/(яма)" }, // примітка без назви — вхід лишається за «приспів»
    { chords: "F  G", words: "Без тактів" }, // мертва зона вхід не забирає
    { chords: "| F | G |", words: "Алілуя" },
  ]).B;
}

// 60 BPM у 4/4: доля — секунда, такт — чотири; рух — з 4 с.
const run = (over: Partial<AutoscrollRun> = {}): AutoscrollRun => ({ line: 0, startedAt: 0, bpm: 60, timeSignature: "4/4", device: "a", ...over });
const cues = (r: AutoscrollRun, from = 0, to = 60) =>
  cuesBetween(r, from * 1000, to * 1000, timedLines(song()), partEntries(song())).map((c) => [c.at / 1000, c.kind === "name" ? c.text : c.n]);

describe("підказки: що сказати", () => {
  it("назва примітки — до двокрапки, дужок, тире; без [] і позначок повтору", () => {
    expect(cueLabel("/Брідж:")).toBe("брідж");
    expect(cueLabel("/[BRIDGE] (x1)")).toBe("bridge");
    expect(cueLabel("/Bridge 1 2X:")).toBe("bridge 1");
    expect(cueLabel("/1 куплет: Света")).toBe("1 куплет");
    expect(cueLabel("/Приспів х2")).toBe("приспів");
    expect(cueLabel("/Приспів 1р.")).toBe("приспів");
    expect(cueLabel("/Приспів - всі разом")).toBe("приспів");
    expect(cueLabel("/Перед-приспів:")).toBe("перед-приспів");
    expect(cueLabel("/(яма)")).toBeNull();
    expect(cueLabel("/")).toBeNull();
  });

  it("вхід — перший рядок з часом після примітки; кілька приміток — найближча з назвою", () => {
    expect([...partEntries(song())]).toEqual([
      [1, "куплет 1"],
      [4, "bridge"],
      [8, "приспів"],
    ]);
  });
});

describe("підказки: коли звучать", () => {
  it("напис — на початку передостаннього такту, «три, два, один» — на останніх трьох долях", () => {
    // Вхід у «bridge» — 4 + 8 = 12 с, у «приспів» — 16 с; вхід у рядок старту мовчить.
    expect(cues(run())).toEqual([
      [4, "bridge"],
      [8, "приспів"],
      [9, 3],
      [10, 2],
      [11, 1],
      [13, 3],
      [14, 2],
      [15, 1],
    ]);
  });

  it("на такт відліку нічого не випадає — там свій відлік", () => {
    // Старт з «bridge» (рядок 4): рух з 4 с, вхід у «приспів» — 8 с; напис випав би на 0 с.
    expect(cues(run({ line: 3 }))).toEqual([
      [5, 3],
      [6, 2],
      [7, 1],
    ]);
  });

  it("лише в проміжку — кожна підказка звучить раз", () => {
    expect(cues(run(), 9, 11)).toEqual([
      [9, 3],
      [10, 2],
    ]);
    expect(cues(run(), 11, 13)).toEqual([[11, 1]]);
  });

  it("пісня без приміток — мовчить; випередження напису — у долях такту", () => {
    const bare = makePair([{ chords: "| C | G |", words: "Ти святий" }]).B;
    expect(cuesBetween(run(), 0, 60_000, timedLines(bare), partEntries(bare))).toEqual([]);
    expect(nameLeadBeats(4)).toBe(8);
    expect(nameLeadBeats(3)).toBe(6);
    expect(nameLeadBeats(2)).toBe(5);
  });
});

describe("підказки: старт з такту (SCROLL-46)", () => {
  it("входи рахуються від початку рядка старту, на такті відліку — мовчать", () => {
    // Другий такт «Ти святий», тап у 0: рух з 4 с, «Господь» (брідж) — з 8 с, його напис (0 с) випав би на відлік.
    // «Приспів» — з 12 с, напис за два такти — рівно на початку руху.
    const r = startRun({ bpm: 60, timeSignature: "4/4", device: "a" }, 1, 384, 0, true, timedLines(song()));
    const got = cues(r, -10, 9);
    expect(got).toEqual([
      [4, "приспів"],
      [5, 3],
      [6, 2],
      [7, 1],
    ]);
  });
});
