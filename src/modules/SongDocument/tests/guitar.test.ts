/** Гітара: що пише правиця (`SONG-210`) і що з того звучить (`PLAY-75`). */
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { change, makePair } from "./harness";
import { addLane, GUITAR_ROWS, linesOf, readRange, staffColumns, staffSlotForWrite, toggleHit } from "../model";
import { staffPlan } from "../playback/timeline";

const STEP = 12;
const row = (name: (typeof GUITAR_ROWS)[number]) => GUITAR_ROWS.indexOf(name);

/** Рядки акордів; у кожному — та сама доріжка гітари. */
function song(...chords: string[]) {
  const net = makePair(chords.map((c) => ({ chords: c, words: "Ти святий" })));
  let lane = "";
  change(net.A, () => (lane = addLane(net.A, "guitar", linesOf(net.A))));
  const slot = (ln = 0) => linesOf(net.A)[ln].get(lane) as Y.Map<unknown>;
  const tap = (time: number, line: (typeof GUITAR_ROWS)[number], ln = 0) =>
    change(net.A, () => toggleHit("guitar", staffSlotForWrite("guitar", linesOf(net.A)[ln], lane), "4/4", time, row(line), STEP));
  /** Що записано в рядку: «тік: лінії». */
  const written = (ln = 0) => staffColumns("guitar", slot(ln), "4/4", 1536).map((c) => `${c.time}: ${c.notes.map((n) => GUITAR_ROWS[n.line]).join(" ")}`);
  /** Що звучить: тік, що робить рука й ноти «струна:висота» в порядку удару. */
  const plays = (ln = 0, capo = 0) =>
    staffPlan(net.B, lane, ln, capo)!.hits.flatMap((h) => (h.kind === "guitar" ? [`${h.tick} ${h.play} ${h.notes.map((n) => `${n.string}:${n.midi}`).join(" ")}`.trim()] : []));
  const hands = (ln = 0) => staffPlan(net.B, lane, ln)!.hits.flatMap((h) => (h.kind === "hand" ? [`${h.tick} ${h.chord ?? "—"}`] : []));
  return { net, lane, slot, tap, written, plays, hands };
}

describe("гітара: запис", () => {
  it("щипки однієї миті складаються, той самий ще раз — стирається", () => {
    const { tap, written } = song("| C |");
    tap(0, "5");
    tap(0, "2");
    tap(48, "3");
    expect(written()).toEqual(["0: 2 5", "48: 3"]);
    tap(0, "2");
    expect(written()).toEqual(["0: 5", "48: 3"]);
  });

  it("у клітинці — або удар по всіх струнах, або щипки: нове змінює старе", () => {
    const { tap, written } = song("| C |");
    tap(0, "5");
    tap(0, "1");
    tap(0, "↓");
    expect(written()).toEqual(["0: ↓"]);
    tap(0, "↑");
    expect(written()).toEqual(["0: ↑"]);
    tap(0, "6");
    expect(written()).toEqual(["0: 6"]);
    tap(12, "✕"); // сусідня клітинка — інша мить
    expect(written()).toEqual(["0: 6", "12: ✕"]);
  });

  it("копія такту несе удари й щипки", () => {
    const { tap, slot } = song("| C |");
    tap(0, "↓");
    tap(96, "4");
    expect(readRange("guitar", slot(), "4/4", 0, 384).notes.map((n) => [n.time, n.line, n.value])).toEqual([
      [0, row("↓"), "o"],
      [96, row("4"), "o"],
    ]);
  });
});

describe("гітара: що звучить", () => {
  it("той самий перебір бере ноти того акорду, що звучить", () => {
    const { tap, plays } = song("| Am . F . |");
    for (const at of [0, 192]) {
      tap(at, "4");
      tap(at + 48, "2");
    }
    expect(plays()).toEqual(["0 pluck 4:52", "48 pluck 2:60", "192 pluck 4:53", "240 pluck 2:60"]); // Am: E, C; F: F, C
  });

  it("удар вниз — усі струни акорду від товстої, вгору — тонкі від тонкої, глухий — теж по струнах", () => {
    const { tap, plays } = song("| G |");
    tap(0, "↓");
    tap(96, "↑");
    tap(192, "✕");
    expect(plays()).toEqual(["0 down 6:43 5:47 4:50 3:55 2:59 1:67", "96 up 1:67 2:59 3:55 4:50", "192 mute 6:43 5:47 4:50 3:55 2:59 1:67"]);
  });

  it("у D нижні струни в ударі мовчать, а щипок шостої бере звук акорду", () => {
    const { tap, plays } = song("| D |");
    tap(0, "↓");
    tap(96, "6");
    expect(plays()).toEqual(["0 down 4:50 3:57 2:62 1:66", "96 pluck 6:42"]); // F#
  });

  it("акорду немає — мовчить усе, крім глухого удару", () => {
    const { tap, plays, hands } = song("| _ C |");
    tap(0, "5");
    tap(48, "↓");
    tap(96, "✕");
    tap(192, "5");
    expect(plays()).toEqual(["96 mute", "192 pluck 5:48"]);
    expect(hands()).toEqual(["0 —", "192 C"]);
  });

  it("ліва рука міняє акорд на межі акордів і тактів; крізь кінець рядка тримає той самий", () => {
    const { hands } = song("| Am . F . | G . ", ". . |");
    expect(hands(0)).toEqual(["0 Am", "192 F", "384 G"]);
    expect(hands(1)).toEqual(["0 G"]);
  });

  it("рояля під гітарою немає, долі для метронома є", () => {
    const { net, lane, tap } = song("| C |");
    tap(0, "↓");
    const plan = staffPlan(net.B, lane, 0)!;
    expect(plan.hits.some((h) => h.kind === "chord")).toBe(false);
    expect(plan.beats).toEqual([0, 96, 192, 288]);
  });

  it("з каподастром рука інша, а звучить та сама гармонія", () => {
    const { net, tap, plays } = song("| Bb |");
    change(net.A, () => net.A.doc.getMap("meta").set("key", "Asharp"));
    tap(0, "↓");
    expect(plays()).toEqual(["0 down 5:46 4:53 3:58 2:62 1:65"]);
    expect(plays(0, 3)).toEqual(["0 down 6:46 5:50 4:53 3:58 2:62 1:70"]); // G на третьому ладі
  });
});
