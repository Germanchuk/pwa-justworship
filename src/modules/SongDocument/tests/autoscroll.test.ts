/** Автоскрол на моделі рядків (ADR-0012): позиція за довжинами рядків (з тактів акордів, `SONG-131`), у всіх однакова. */
import { describe, expect, it } from "vitest";
import { makePair } from "./harness";
import { endAt, followerStopAt, hasSegments, LINGER_BARS, locate, momentAt, parseRun, phaseAt, rebase, timedLines, withEnd, type AutoscrollRun } from "../autoscroll/run";
import { beatsBetween } from "../autoscroll/click";

/** Рядки: два такти, порожній, структурна примітка, такт, акорди без тактів (часу не мають), такт. */
function song() {
  const net = makePair([
    { chords: "| C | G |", words: "Ти святий" },
    { words: "" },
    { words: "/Приспів" },
    { chords: "| Am |", words: "Господь" },
    { chords: "F  G", words: "Без тактів" },
    { chords: "| F |", words: "Алілуя" },
  ]);
  return net.B; // рахує інший учасник — такти приїхали з документом
}

// 60 BPM у 4/4: доля — секунда, такт — чотири.
const run = (over: Partial<AutoscrollRun> = {}): AutoscrollRun => ({ line: 0, startedAt: 0, bpm: 60, timeSignature: "4/4", device: "a", ...over });
const at = (r: AutoscrollRun, s: number) => phaseAt(r, s * 1000, timedLines(song()));

describe("автоскрол: позиція", () => {
  it("рядки, що займають час, — з довжинами; порожній, структурна примітка й рядок без тактів часу не займають", () => {
    expect(timedLines(song())).toEqual([
      { ln: 0, ticks: 768 },
      { ln: 3, ticks: 384 },
      { ln: 5, ticks: 384 },
    ]);
  });

  it("такт відліку: долі лічаться назад, мітка блимає на кожну", () => {
    expect(at(run(), 0)).toEqual({ kind: "count-in", ln: 0, left: 4, on: true });
    expect(at(run(), 1.6)).toEqual({ kind: "count-in", ln: 0, left: 3, on: false });
    expect(at(run(), 3.2)).toEqual({ kind: "count-in", ln: 0, left: 1, on: true });
  });

  it("далі кожен рядок триває свою довжину", () => {
    expect(at(run(), 4)).toEqual({ kind: "moving", ln: 0 });
    expect(at(run(), 11.9)).toEqual({ kind: "moving", ln: 0 }); // два такти — вісім секунд
    expect(at(run(), 12)).toEqual({ kind: "moving", ln: 3 }); // порожній і «/Приспів» проскочено
    expect(at(run(), 16)).toEqual({ kind: "moving", ln: 5 }); // і рядок без тактів
    expect(at(run(), 20)).toEqual({ kind: "ended" });
  });

  it("старт з рядка без часу — з наступного, що звучить; за кінцем пісні — одразу кінець", () => {
    expect(at(run({ line: 1 }), 0)).toMatchObject({ kind: "count-in", ln: 3 });
    expect(at(run({ line: 1 }), 8)).toEqual({ kind: "moving", ln: 5 });
    expect(at(run({ line: 4 }), 0)).toMatchObject({ kind: "count-in", ln: 5 });
    expect(at(run({ line: 9 }), 0)).toEqual({ kind: "ended" });
  });

  it("пісня без тактів часу не займає — автоскрол одразу скінчився; пісня, що ще не прийшла, — ні", () => {
    const bare = makePair([{ chords: "D  G/D", words: "Вірим ми" }, { words: "Без акордів" }]).B;
    expect(timedLines(bare)).toEqual([]);
    expect(hasSegments(bare)).toBe(true);
    expect(phaseAt(run(), 0, timedLines(bare))).toEqual({ kind: "ended" });
    expect(hasSegments(makePair([]).B)).toBe(false);
  });

  it("точна мить для плавного руху: тік у рядку; на відліку — початок рядка старту; за кінцем — нічого", () => {
    const lines = timedLines(song());
    const m = (s: number) => momentAt(run(), s * 1000, lines);
    expect(m(2)).toMatchObject({ at: 0, tick: 0, counting: { left: 2 } });
    expect(m(4)).toEqual({ at: 0, tick: 0, counting: null });
    expect(m(8)).toEqual({ at: 0, tick: 384, counting: null }); // посередині двотактового рядка
    expect(m(13)).toEqual({ at: 1, tick: 96, counting: null }); // чверть такту в «Господь»
    expect(m(20)).toBeNull();
  });

  it("6/8: BPM рахує вісімки, відлік — шість долей", () => {
    const r = run({ bpm: 120, timeSignature: "6/8" }); // доля — пів секунди, такт — три
    expect(at(r, 0.5)).toMatchObject({ kind: "count-in", left: 5 });
    expect(at(r, 3)).toEqual({ kind: "moving", ln: 0 });
  });

  it("годинник того, хто стартував, попереду мого — у мене ще початок відліку", () => {
    expect(at(run({ startedAt: 500 }), 0)).toMatchObject({ kind: "count-in", left: 4 });
  });

  it("битий запис у кімнаті гурту — автоскролу немає", () => {
    expect(parseRun(run())).toEqual(run());
    expect(parseRun({ ...run(), bpm: 0 })).toBeNull();
    expect(parseRun({ ...run(), timeSignature: "четверті" })).toBeNull();
    expect(parseRun({ ...run(), device: 7 })).toBeNull();
    expect(parseRun("autoscroll")).toBeNull();
  });

  it("де клацати — з запису; невідоме значення й запис старого клієнта — ніде", () => {
    expect(parseRun(run({ click: "host" }))).toEqual(run({ click: "host" }));
    expect(parseRun(run({ click: "device" }))?.click).toBe("device");
    expect(parseRun({ ...run(), click: "зал" })).toEqual(run());
    expect(parseRun(run())?.click).toBeUndefined();
  });
});

describe("автоскрол: кінець пісні (JUS-60)", () => {
  // Рядки 8 + 4 + 4 секунди після такту відліку (4 с): кінець — 20 с.
  it("кінець — мить, коли позиція проходить останній рядок; старт за кінцем — кінця немає", () => {
    const lines = timedLines(song());
    expect(endAt(run(), lines)).toBe(20_000);
    expect(endAt(run({ line: 4 }), lines)).toBe(8_000); // лише «Алілуя»
    expect(endAt(run({ line: 9 }), lines)).toBeNull();
  });

  it("запис старту несе кінець за рахунком ініціатора і переживає кімнату гурту", () => {
    const r = withEnd(run(), timedLines(song()));
    expect(r.endsAt).toBe(20_000);
    expect(parseRun(r)).toEqual(r);
    expect(parseRun({ ...run(), endsAt: "скоро" })).toEqual(run());
  });

  it("решта гурту стирає запис лише з запасом після кінця ініціатора — навіть якщо сама рахує коротше", () => {
    const r = withEnd(run(), timedLines(song()));
    // Пристрій, у якого пісня коротша (стара версія: рядок — один такт), кінця ініціатора не випереджає.
    const shorter = [{ ln: 0, ticks: 384 }, { ln: 3, ticks: 384 }, { ln: 5, ticks: 384 }];
    expect(followerStopAt(r, shorter)).toBe(20_000 + LINGER_BARS * 4_000);
    // Запис клієнта до 2.19.0 кінця не несе — тоді за своїм рахунком, теж із запасом.
    expect(followerStopAt(run(), timedLines(song()))).toBe(20_000 + LINGER_BARS * 4_000);
  });
});

describe("автоскрол: ініціатор гортає (SCROLL-25, SCROLL-26)", () => {
  const lines = () => timedLines(song());

  it("позиція переїжджає на вибрану мить зараз і йде звідти без відліку, у темпі старту", () => {
    const r = rebase(run({ startedAt: 0 }), 30_000, 1, 96, lines()); // «Господь», чверть такту
    expect(r.line).toBe(3);
    expect(momentAt(r, 30_000, lines())).toEqual({ at: 1, tick: 96, counting: null });
    expect(momentAt(r, 33_000, lines())).toEqual({ at: 2, tick: 0, counting: null }); // три долі — і далі
    expect(r.endsAt).toBe(30_000 + 3_000 + 4_000);
    expect(r.bpm).toBe(60);
    expect(r.device).toBe("a");
  });

  it("назад — так само: повтор чи гурт, що не вступив, — додаткові такти", () => {
    const r = rebase(run(), 15_000, 0, 0, lines());
    expect(momentAt(r, 15_000, lines())).toEqual({ at: 0, tick: 0, counting: null });
    expect(r.endsAt).toBe(15_000 + 16_000);
  });

  // Ціль прокрутки росте з миттю: 1 px на тік, рядки підряд; межі сторінки — [0, 1400].
  const want = (clampAt: number) => (at: number, tick: number) => {
    const start = lines().slice(0, at).reduce((s, l) => s + l.ticks, 0);
    return Math.min(Math.max(start + tick - 100, 0), clampAt);
  };

  it("мить під місцем миті екрана: рядок і тік у ньому", () => {
    expect(locate(want(1400), lines(), 768 + 96 - 100)).toEqual({ at: 1, tick: 96 });
    expect(locate(want(1400), lines(), 200 - 100)).toEqual({ at: 0, tick: 200 });
  });

  it("на самому верху — початок пісні; за кінцем — початок останнього рядка, а не кінець", () => {
    expect(locate(want(1400), lines(), 0)).toEqual({ at: 0, tick: 0 });
    expect(locate(want(1400), lines(), 5000)).toEqual({ at: 2, tick: 0 });
    expect(locate(want(1400), [], 0)).toBeNull();
  });
});

describe("автоскрол: метроном", () => {
  const s = (ms: number[]) => ms.map((t) => t / 1000);
  const beats = (r: AutoscrollRun, from: number, to: number) => {
    const out = beatsBetween(r, from * 1000, to * 1000, timedLines(song()));
    return { beats: s(out.beats), ended: out.ended };
  };

  it("з відліком: долі відліку звучать, далі — кожна доля руху", () => {
    expect(beats(run(), 0, 6)).toEqual({ beats: [0, 1, 2, 3, 4, 5], ended: false });
  });

  it("клік — та сама сітка, що й позиція: перша доля руху там, де рушає рядок", () => {
    const r = run();
    const [first] = beats(r, 3.5, 5).beats;
    expect(first).toBe(4);
    expect(at(r, first)).toEqual({ kind: "moving", ln: 0 });
  });

  it("без відліку (старт на такт раніше): першою звучить перша доля руху", () => {
    const r = run({ startedAt: -4000 });
    expect(beats(r, 0, 2)).toEqual({ beats: [0, 1], ended: false });
    expect(at(r, 0)).toEqual({ kind: "moving", ln: 0 });
  });

  it("на кінці пісні клік стихає: доля на кінці останнього рядка вже не звучить", () => {
    expect(beats(run(), 18, 30)).toEqual({ beats: [18, 19], ended: true });
  });

  it("6/8: клацає кожна вісімка", () => {
    expect(beats(run({ bpm: 120, timeSignature: "6/8" }), 0, 2)).toEqual({ beats: [0, 0.5, 1, 1.5], ended: false });
  });
});
