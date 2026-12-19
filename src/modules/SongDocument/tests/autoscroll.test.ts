/** Автоскрол на моделі рядків (ADR-0012): позиція за довжинами рядків (з тактів акордів, `SONG-131`), у всіх однакова. */
import { describe, expect, it } from "vitest";
import { change, makePair } from "./harness";
import { removeLine, textLines, type Song } from "../model";
import { endAt, followerStopAt, hasSegments, LINGER_BARS, locate, momentAt, parseRun, phaseAt, reanchor, rebase, startRun, timedKeys, timedLines, withEnd, type AutoscrollRun } from "../autoscroll/run";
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

describe("автоскрол: правка під час руху (SCROLL-44)", () => {
  const snap = (s: Song) => ({ lines: timedLines(s), keys: timedKeys(s) });
  /** Рядок слів, на якому позиція, — за текстом, а не за номером: номер після правки вище зсувається. */
  const wordsAt = (s: Song, r: AutoscrollRun, sec: number) => {
    const m = momentAt(r, sec * 1000, timedLines(s));
    if (!m) return null;
    const ln = timedLines(s)[m.at].ln;
    let row = -1;
    const tls = textLines(s);
    for (let i = 0; i < tls.length; i++) {
      row++;
      if (tls[i].kind === "chords" && tls[i + 1]?.kind === "words") i++;
      if (row === ln) return { text: tls[i].text, tick: Math.round(m.tick), counting: !!m.counting };
    }
    return null;
  };
  /** Дописати в рядок тексту `tl` з кінця. */
  const append = (s: Song, tl: number, text: string) => {
    const t = textLines(s)[tl];
    s.text.insert(t.at + 1 + t.text.length, text);
  };

  it("видалили рядок вище за рядок старту — позиція на тому самому рядку й миті", () => {
    const s = song();
    const r = withEnd(run({ line: 3 }), timedLines(s));
    const was = snap(s);
    expect(wordsAt(s, r, 6)).toEqual({ text: "Господь", tick: 192, counting: false });
    change(s, () => removeLine(s, 2)); // порожній рядок перед «/Приспів»
    expect(wordsAt(s, r, 6)?.text).toBe("Алілуя"); // номер старту тепер чужий
    const next = reanchor(r, 6000, was, snap(s))!;
    expect(wordsAt(s, next, 6)).toEqual({ text: "Господь", tick: 192, counting: false });
  });

  it("додали такт у рядок, що минув, — гурт не відкочується", () => {
    const s = song();
    const r = withEnd(run(), timedLines(s));
    const was = snap(s);
    change(s, () => append(s, 0, " D |"));
    expect(wordsAt(s, r, 14)?.text).toBe("Ти святий"); // без переносу відкотився б назад
    const next = reanchor(r, 14000, was, snap(s))!;
    expect(wordsAt(s, next, 14)).toEqual({ text: "Господь", tick: 192, counting: false });
    expect(next.endsAt).toBe(r.endsAt); // решта пісні та сама — і кінець той самий
  });

  it("правка попереду позиції — позиція та сама, зсувається лише кінець", () => {
    const s = song();
    const r = withEnd(run(), timedLines(s));
    const was = snap(s);
    change(s, () => append(s, 8, " C |")); // такт в останній рядок
    const next = reanchor(r, 14000, was, snap(s))!;
    expect(next).toEqual({ ...r, endsAt: r.endsAt! + 4000 });
    expect(reanchor(run(), 14000, was, snap(s))).toBeNull(); // запис без кінця — і писати нічого
  });

  it("рядок позиції лишився без тактів — позиція на початку наступного", () => {
    const s = song();
    const r = withEnd(run(), timedLines(s));
    const was = snap(s);
    const t = textLines(s)[4]; // «| Am |»
    change(s, () => {
      s.text.delete(t.at + 1, t.text.length);
      s.text.insert(t.at + 1, "Am");
    });
    const next = reanchor(r, 14000, was, snap(s))!;
    expect(wordsAt(s, next, 14)).toEqual({ text: "Алілуя", tick: 0, counting: false });
  });

  it("на такт відліку — старт з того самого рядка", () => {
    const s = song();
    const r = withEnd(run({ line: 3 }), timedLines(s));
    const was = snap(s);
    change(s, () => removeLine(s, 2));
    const next = reanchor(r, 1000, was, snap(s))!;
    expect(next.line).toBe(2);
    expect(next.startedAt).toBe(r.startedAt);
    expect(wordsAt(s, next, 1)).toEqual({ text: "Господь", tick: 0, counting: true });
  });

  it("нічого не змінилось — запису не пишу", () => {
    const s = song();
    const r = withEnd(run(), timedLines(s));
    expect(reanchor(r, 14000, snap(s), snap(s))).toBeNull();
  });
});

describe("автоскрол: старт з такту під міткою (SCROLL-46)", () => {
  const base = { bpm: 60, timeSignature: "4/4", device: "a" } as const;
  // Старт з другого такту першого рядка «| C | G |» (тік 384), тап у мить 0.
  it("відлік — на такті старту, далі рух із нього", () => {
    const lines = timedLines(song());
    const r = startRun(base, 0, 384, 0, true, lines);
    expect(r.countAt).toBe(0);
    expect(r.startedAt).toBe(-4000);
    expect(momentAt(r, 1000, lines)).toMatchObject({ at: 0, tick: 384, counting: { left: 3 } });
    expect(momentAt(r, 4000, lines)).toMatchObject({ at: 0, tick: 384, counting: null });
    expect(momentAt(r, 6000, lines)).toMatchObject({ at: 0, tick: 576, counting: null });
    expect(momentAt(r, 8000, lines)).toMatchObject({ at: 1, tick: 0 }); // рядок «Господь»
    expect(endAt(r, lines)).toBe(16000); // такт решти рядка + два однотактові
    expect(r.endsAt).toBe(16000);
  });

  it("клієнт без `countAt` після відліку на тому самому місці, а на відліку — у попередньому такті", () => {
    const lines = timedLines(song());
    const r = startRun(base, 0, 384, 0, true, lines);
    const old = { ...r };
    delete old.countAt;
    for (const t of [4000, 6000, 9000, 13000]) expect(momentAt(old, t, lines)).toEqual(momentAt(r, t, lines));
    expect(momentAt(old, 1000, lines)).toMatchObject({ at: 0, tick: 96, counting: null });
  });

  it("на відліку мить рівно на початку такту, хоч би який темп (не 383,9999)", () => {
    const lines = timedLines(song());
    const r = startRun({ ...base, bpm: 73 }, 0, 384, Date.now(), true, lines);
    expect(momentAt(r, r.countAt! + 100, lines)).toMatchObject({ at: 0, tick: 384 });
  });

  it("без відліку — рух з такту одразу, `countAt` не потрібен", () => {
    const lines = timedLines(song());
    const r = startRun(base, 0, 384, 0, false, lines);
    expect(r.countAt).toBeUndefined();
    expect(momentAt(r, 0, lines)).toMatchObject({ at: 0, tick: 384, counting: null });
  });

  it("з початку рядка — запис той самий, що й досі", () => {
    const lines = timedLines(song());
    expect(startRun(base, 3, 0, 500, true, lines)).toEqual(withEnd({ ...base, line: 3, startedAt: 500 }, lines));
  });

  it("перенос ініціатора скидає відлік; `countAt` переживає розбір запису", () => {
    const lines = timedLines(song());
    const r = startRun(base, 0, 384, 0, true, lines);
    expect(rebase(r, 10000, 1, 0, lines).countAt).toBeUndefined();
    expect(parseRun(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });
});
