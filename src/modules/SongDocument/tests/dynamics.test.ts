/**
 * Динаміка — задуми на доріжках динаміки (`SONG-66`…, `SONG-100`…): загальна й
 * учасників, фарбування цілими рядками, задуми крізь рядки, Enter,
 * склеювання й видалення рядків, одночасні правки, undo мазка, перенесення
 * старої динаміки з маркерів. Довжину рядку дають такти акордів (`SONG-131`):
 * рядки засіву — з тактом `| C |`; рядки лише зі словами часу не мають (`SONG-134`).
 */
import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import {
  addPlan,
  beatTicks,
  colorAt,
  DynamicsLayer,
  DynamicsStepKey,
  eraseIn,
  layout,
  legacyDynamics,
  lineLength,
  linesOf,
  LINE_END,
  mergeLine,
  movePlan,
  newPlanSpan,
  placeAt,
  placePlan,
  paintLines,
  plansMap,
  removeLine,
  resolvePlans,
  setPlanSpan,
  Song,
  songTick,
  splitLine,
  stripeOf,
  updatePlan,
  upgradeDynamics,
} from "../model";
import { change, makePair, setBars } from "./harness";
import { at, setup, tick } from "./testKit";

/** Такт `4/4` у тіках (384 на цілу ноту) — довжина рядка з `| C |`. */
const BAR = 384;
/** Рядок пісні на один такт: акорди над словами. */
const bar = (words: string) => ({ chords: "| C |", words });
const SEED = ["Ти святий", "Господь", "Алилуя"].map(bar);
const FOUR = ["Ти святий, Господь", "Твоє світло", "Серед ночі", "Сяє нам"].map(bar);
/** Рядки лише зі словами — без тактів, часу не мають; рядок пісні = рядок тексту. */
const WORDS = [{ words: "Ти святий" }, { words: "Господь" }, { words: "Алилуя" }];

/** Рядок тексту слів рядка пісні `ln` (під акордами — другий). */
const wordsOf = (song: Song, ln: number) => layout(song)[ln].first + layout(song)[ln].texts - 1;
/** Склеїти рядок пісні з попереднім цілком — Backspace на початку кожного його рядка тексту. */
const joinRow = (song: Song, ln: number) => {
  const { first, texts } = layout(song)[ln];
  for (let i = 0; i < texts; i++) mergeLine(song, first);
};
/** Прибрати рядок пісні цілком — усі його рядки тексту. */
const dropRow = (song: Song, ln: number) => {
  const { first, texts } = layout(song)[ln];
  for (let tl = first + texts - 1; tl >= first; tl--) removeLine(song, tl);
};

/** Колір на початку кожного рядка. */
const colors = (song: Song, layer: DynamicsLayer = null) => layout(song).map((_, ln) => colorAt(song, ln, layer));
const paint = (song: Song, lns: number[], key: DynamicsStepKey | null, layer: DynamicsLayer = null, who = "Оля") =>
  change(song, () => paintLines(song, lns.map((ln) => linesOf(song)[ln]), key, layer, who));
/** Задуми шару коротко: «рядок:тік–рядок:тік колір текст». */
const spans = (song: Song, layer: DynamicsLayer = null) =>
  resolvePlans(song, layer).map((v) => `${v.start.ln}:${v.start.tick}-${v.end.ln}:${v.end.tick} ${v.plan.color ?? "·"}${v.plan.body ? ` ${v.plan.body}` : ""}`);
const plan = (song: Song, layer: DynamicsLayer, from: [number, number], to: [number, number], body = "", color: DynamicsStepKey | null = null) => {
  let id = "";
  change(song, () => (id = addPlan(song, layer, { ln: from[0], tick: from[1] }, { ln: to[0], tick: to[1] }, "Оля", color, body)));
  return id;
};

describe("фарбування", () => {
  it("загальна доріжка спільна: Оля фарбує — Герман бачить той самий колір; гумка стирає", () => {
    const net = makePair(SEED);
    paint(net.A, [1], "loud");
    expect(colors(net.B)).toEqual([null, "loud", null]);
    paint(net.B, [1], null);
    expect(colors(net.A)).toEqual([null, null, null]);
    expect(plansMap(net.A.doc).size).toBe(0);
  });

  it("тиша — нульовий крок: фарбується й стирається, як інші, і доходить до інших", () => {
    const net = makePair(SEED);
    paint(net.A, [0], "silence");
    expect(colors(net.B)).toEqual(["silence", null, null]);
    paint(net.A, [0], null);
    expect(colors(net.B)).toEqual([null, null, null]);
  });

  it("порожній рядок і /примітку мазок не фарбує — фарбує лише відрізки", () => {
    const { A } = makePair([bar("Ти святий"), { words: "" }, { words: "/Приспів" }, bar("Господь")]);
    paint(A, [0, 1, 2, 3], "calm");
    expect(colors(A)).toEqual(["calm", null, null, "calm"]);
    // Порожній рядок і примітка розривають задум: два, а не один.
    expect(spans(A)).toEqual([`0:0-0:${BAR} calm`, `3:0-3:${BAR} calm`]);
  });

  it("мазок по сусідніх рядках одним кольором — один задум крізь рядки (`SONG-117`)", () => {
    const { A } = makePair(FOUR);
    paint(A, [0, 1, 2], "calm");
    expect(spans(A)).toEqual([`0:0-2:${BAR} calm`]);
  });

  it("домалювали сусідній рядок тим самим кольором — задум подовжується, текст лишається", () => {
    const { A } = makePair(FOUR);
    paint(A, [0, 1], "calm");
    const [{ plan: p }] = resolvePlans(A, null);
    change(A, () => updatePlan(A.doc, p.id, { body: "тихо, лише клавіші" }));
    paint(A, [2], "calm");
    expect(spans(A)).toEqual([`0:0-2:${BAR} calm тихо, лише клавіші`]);
    // І з другого боку: задум, що починається одразу після, теж зливається.
    paint(A, [3], "loud");
    paint(A, [3], "calm");
    expect(spans(A)).toEqual([`0:0-3:${BAR} calm тихо, лише клавіші`]);
  });

  it("перефарбували рядок посеред задуму — задум ділиться, текст лишається в обох шматках", () => {
    const { A } = makePair(FOUR);
    paint(A, [0, 1, 2, 3], "calm");
    const [{ plan: p }] = resolvePlans(A, null);
    change(A, () => updatePlan(A.doc, p.id, { body: "м'яко" }));
    paint(A, [1, 2], "loud");
    expect(spans(A)).toEqual([`0:0-0:${BAR} calm м'яко`, `1:0-2:${BAR} loud`, `3:0-3:${BAR} calm м'яко`]);
    expect(colors(A)).toEqual(["calm", "loud", "loud", "calm"]);
  });

  it("рядок уже такого кольору — мазок нічого не змінює", () => {
    const { A } = makePair(FOUR);
    paint(A, [0, 1, 2], "calm");
    const [{ plan: p }] = resolvePlans(A, null);
    change(A, () => updatePlan(A.doc, p.id, { body: "м'яко" }));
    const before = JSON.stringify(plansMap(A.doc).toJSON());
    paint(A, [1], "calm");
    expect(JSON.stringify(plansMap(A.doc).toJSON())).toBe(before);
  });

  it("відрізок став порожнім — задум лишається в документі, але його не видно; повернулись слова — видно знову", () => {
    // Посередині — рядок лише зі словами: без тактів, але фарбується цілим (`SONG-134`).
    const { A } = makePair([bar("Ти святий"), { words: "Господь" }, bar("Алилуя")]);
    paint(A, [1], "calm");
    expect(spans(A)).toEqual([`1:0-1:${LINE_END} calm`]);
    change(A, () => eraseIn(A, wordsOf(A, 1), 0, "Господь".length));
    expect(colors(A)).toEqual([null, null, null]);
    expect(plansMap(A.doc).size).toBe(1);
    change(A, () => A.text.insert(layout(A)[1].at + 1, "Господь"));
    expect(colors(A)).toEqual([null, "calm", null]);
  });
});

describe("доріжки учасників", () => {
  it("своя доріжка — окремий шар: загальну не чіпає, і її бачать усі", () => {
    const net = makePair(SEED);
    paint(net.A, [0], "loud");
    paint(net.A, [0, 1], "calm", "Оля");
    expect(colors(net.A)).toEqual(["loud", null, null]);
    expect(colors(net.B, "Оля")).toEqual(["calm", "calm", null]);
    expect(colors(net.B, "Герман")).toEqual([null, null, null]);
  });

  it("гумка на своїй доріжці стирає лише своє — загальне на місці", () => {
    const { A } = makePair(SEED);
    paint(A, [0], "loud");
    paint(A, [0], "calm", "Оля");
    paint(A, [0], null, "Оля");
    expect(colors(A)).toEqual(["loud", null, null]);
    expect(colors(A, "Оля")).toEqual([null, null, null]);
  });

  it("двоє одночасно фарбують той самий рядок кожен для себе — обидва кольори цілі", () => {
    const net = makePair(SEED);
    net.unlink();
    paint(net.A, [1], "calm", "Оля");
    paint(net.B, [1], "loud", "Герман");
    net.link();
    for (const song of [net.A, net.B]) {
      expect(colors(song, "Оля")).toEqual([null, "calm", null]);
      expect(colors(song, "Герман")).toEqual([null, "loud", null]);
    }
  });
});

describe("задум крізь рядки", () => {
  it("коментар у межах рядка і крізь рядки (`SONG-103`)", () => {
    const net = makePair(FOUR);
    plan(net.A, "Оля", [0, 0], [0, 96], "тиша");
    plan(net.A, "Оля", [0, 192], [2, 96], "арпеджіо");
    expect(spans(net.A, "Оля")).toEqual(["0:0-0:96 · тиша", "0:192-2:96 · арпеджіо"]);
    expect(spans(net.B, "Оля")).toEqual(spans(net.A, "Оля"));
  });

  it("новий задум — один такт від місця; до кінця рядка менше — переходить у наступний відрізок (`SONG-107`)", () => {
    const { A } = makePair([bar("Перший"), { words: "" }, { words: "/Приспів" }, bar("Другий")]);
    expect(newPlanSpan(A, { ln: 0, tick: 0 })).toEqual({ ln: 0, tick: BAR });
    expect(newPlanSpan(A, { ln: 0, tick: 288 })).toEqual({ ln: 3, tick: 288 });
    expect(newPlanSpan(A, { ln: 3, tick: 192 })).toEqual({ ln: 3, tick: BAR });
  });

  it("доля — одиниця знаменника (`SONG-104`)", () => {
    expect(beatTicks("4/4")).toBe(96);
    expect(beatTicks("6/8")).toBe(48);
  });

  it("нові межі — в іншому рядку", () => {
    const { A } = makePair(FOUR);
    const id = plan(A, "Оля", [0, 0], [0, 96], "x");
    change(A, () => setPlanSpan(A, id, { ln: 1, tick: 48 }, { ln: 3, tick: 0 }));
    // Кінець на самому початку рядка — це кінець попереднього.
    expect(spans(A, "Оля")).toEqual([`1:48-2:${BAR} · x`]);
  });

  it("перенесли задум — тривалість та сама, і крізь межу рядків (`SONG-121`)", () => {
    const net = makePair(FOUR);
    const id = plan(net.A, "Оля", [0, 0], [0, 192], "x");
    change(net.A, () => movePlan(net.A, id, { ln: 1, tick: 96 }));
    expect(spans(net.A, "Оля")).toEqual(["1:96-1:288 · x"]);
    change(net.A, () => movePlan(net.A, id, { ln: 1, tick: 288 }));
    expect(spans(net.A, "Оля")).toEqual(["1:288-2:96 · x"]);
    expect(spans(net.B, "Оля")).toEqual(spans(net.A, "Оля"));
  });

  it("перенесений задум не виходить за кінець пісні — стає впритул до кінця", () => {
    const { A } = makePair(FOUR);
    const id = plan(A, "Оля", [0, 0], [0, 192], "x");
    change(A, () => movePlan(A, id, { ln: 3, tick: 288 }));
    expect(spans(A, "Оля")).toEqual([`3:192-3:${BAR} · x`]);
  });

  it("задуми доріжки налазять: новий — цілий такт і поверх наступного, і в зайнятому місці (`SONG-105`)", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [1, 96], [1, 288], "далі");
    let id: string | null = null;
    change(A, () => (id = placePlan(A, "Оля", { ln: 0, tick: 288 }, "Оля")));
    expect(spans(A, "Оля")).toEqual(["0:288-1:288 ·", "1:96-1:288 · далі"]);
    change(A, () => (id = placePlan(A, "Оля", { ln: 1, tick: 192 }, "Оля")));
    expect(id).not.toBeNull();
    expect(spans(A, "Оля")[2]).toBe("1:192-2:192 ·");
  });

  it("налізли — видно новіший (`SONG-105`)", () => {
    const { A } = makePair(FOUR);
    const old = plan(A, "Оля", [1, 96], [1, 288], "", "calm");
    change(A, () => plansMap(A.doc).set(old, { ...plansMap(A.doc).get(old)!, t: 1 }));
    plan(A, "Оля", [1, 192], [2, 192], "", "loud");
    const stripe = stripeOf(resolvePlans(A, "Оля"), 1, BAR).map((p) => `${p.from}-${p.to} ${p.view.plan.color}`);
    expect(stripe).toEqual(["96-192 calm", `192-${BAR} loud`]);
  });

  it("новий задум біля самого кінця пісні — коротший за такт; у самому кінці — нічого", () => {
    const { A } = makePair(FOUR);
    let id: string | null = null;
    change(A, () => (id = placePlan(A, null, { ln: 3, tick: 288 }, "Оля")));
    expect(spans(A, null)).toEqual([`3:288-3:${BAR} ·`]);
    change(A, () => (id = placePlan(A, null, { ln: 3, tick: BAR }, "Оля")));
    expect(id).toBeNull();
  });

  it("перенесений задум лягає, де відпустили, — і поверх сусіда тієї самої тривалості, і іншої (`SONG-121`)", () => {
    const net = makePair(FOUR);
    plan(net.A, "Оля", [0, 288], [1, 96], "перший");
    const id = plan(net.A, "Оля", [2, 0], [2, 192], "другий");
    change(net.A, () => movePlan(net.A, id, { ln: 0, tick: 288 }));
    // Той самий початок — порядок між ними вирішує час створення (той самий мілісекундний тут), тож без порядку.
    expect(spans(net.A, "Оля").sort()).toEqual(["0:288-1:96 · другий", "0:288-1:96 · перший"]);
    change(net.A, () => movePlan(net.A, id, { ln: 1, tick: 0 }));
    expect(spans(net.A, "Оля")).toEqual(["0:288-1:96 · перший", "1:0-1:192 · другий"]);
    expect(spans(net.B, "Оля")).toEqual(spans(net.A, "Оля"));
  });

  it("край тягнеться й поверх сусідніх задумів доріжки", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [0, 0], [0, 192], "перший");
    const id = plan(A, "Оля", [1, 0], [1, 192], "другий");
    plan(A, "Оля", [2, 96], [2, 192], "третій");
    change(A, () => setPlanSpan(A, id, { ln: 0, tick: 96 }, { ln: 2, tick: 288 }));
    expect(spans(A, "Оля")[1]).toBe("0:96-2:288 · другий");
  });

  it("хто зверху — за часом створення, не правки: старіший, перенесений на новіший, лягає під нього", () => {
    const { A } = makePair(FOUR);
    const old = plan(A, "Оля", [0, 0], [0, 192], "", "calm");
    change(A, () => plansMap(A.doc).set(old, { ...plansMap(A.doc).get(old)!, t: 1 }));
    plan(A, "Оля", [2, 0], [2, 192], "", "loud");
    change(A, () => movePlan(A, old, { ln: 2, tick: 0 }));
    expect(colorAt(A, 2, "Оля")).toBe("loud");
  });

  it("рядок без тактів: задум покриває його цілим, межі — лише по краях, часу він не додає (`SONG-134`)", () => {
    const { A } = makePair([bar("Перший"), { words: "Без тактів" }, bar("Другий")]);
    plan(A, null, [0, 192], [2, 96], "крізь");
    expect(stripeOf(resolvePlans(A, null), 1, 0).map((p) => [p.from, p.to])).toEqual([[0, LINE_END]]);
    expect(songTick(A, { ln: 2, tick: 96 })).toBe(BAR + 96);
    expect(newPlanSpan(A, { ln: 0, tick: 288 })).toEqual({ ln: 2, tick: 288 });
    // Межа посеред рядка без тактів стає на його край.
    plan(A, "Оля", [0, 0], [1, 48], "до кінця");
    plan(A, "Оля", [1, 48], [2, 96], "з початку");
    expect(spans(A, "Оля")).toEqual([`0:0-1:${LINE_END} · до кінця`, "1:0-2:96 · з початку"]);
  });

  it("задум на цілі рядки переноситься тією самою тривалістю; порожні рядки й примітки часу не мають", () => {
    const { A } = makePair([bar("Перший"), bar("Другий"), { words: "" }, { words: "/Приспів" }, bar("Третій")]);
    const id = plan(A, "Оля", [0, 0], [1, LINE_END], "x");
    expect(songTick(A, { ln: 4, tick: 96 })).toBe(2 * BAR + 96);
    expect(placeAt(A, 2 * BAR + 96)).toEqual({ ln: 4, tick: 96 });
    change(A, () => movePlan(A, id, { ln: 1, tick: 0 }));
    expect(spans(A, "Оля")).toEqual([`1:0-4:${BAR} · x`]);
  });
});

describe("рядки змінюються", () => {
  it("Enter у пофарбованому рядку — обидві частини того самого кольору, і загальна, і своя (`SONG-69`)", () => {
    const { A } = makePair(SEED);
    paint(A, [0], "calm");
    paint(A, [0], "loud", "Оля");
    // Enter у словах: друга частина — рядок без тактів, фарбується цілим.
    change(A, () => splitLine(A, { line: wordsOf(A, 0), offset: 3 }));
    expect(colors(A)).toEqual(["calm", "calm", null, null]);
    expect(colors(A, "Оля")).toEqual(["loud", "loud", null, null]);
  });

  it("Enter посеред задуму, що закінчується посеред рядка, — задум той самий", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [0, 96], [1, 96], "крізь");
    // Enter у словах: друга частина — рядок без тактів, час задуму той самий.
    change(A, () => splitLine(A, { line: wordsOf(A, 0), offset: 4 }));
    expect(spans(A, "Оля")).toEqual(["0:96-2:96 · крізь"]);
    change(A, () => splitLine(A, { line: wordsOf(A, 2), offset: 3 }));
    expect(spans(A, "Оля")).toEqual(["0:96-2:96 · крізь"]);
  });

  it("склеювання рядків пісні — другий зникає разом із задумами в ньому; його такти стали словами й часу не дають (ADR-0013)", () => {
    const { A } = makePair(SEED);
    paint(A, [0], "calm");
    paint(A, [1], "loud");
    change(A, () => joinRow(A, 1));
    expect(layout(A)[0].words).toBe("Ти святий| C |Господь");
    expect(lineLength(layout(A)[0].line, "4/4")).toBe(8);
    expect(colors(A)).toEqual(["calm", null]);
    expect(spans(A)).toEqual([`0:0-0:${BAR} calm`]);
  });

  it("склеїли лише акорди другого рядка зі словами першого — другий лишається словами без тактів, зі своїми задумами", () => {
    const { A } = makePair(SEED);
    paint(A, [1], "loud");
    change(A, () => mergeLine(A, layout(A)[1].first));
    expect(lineLength(layout(A)[1].line, "4/4")).toBe(0);
    expect(spans(A)).toEqual([`1:0-1:${LINE_END} loud`]);
  });

  it("склеювання: задум, що закінчувався в другому рядку, — до кінця першого; що починався в ньому — з наступного", () => {
    const { A } = makePair(FOUR);
    setBars(A, 0, 12); // такт і 4/8
    plan(A, "Оля", [0, 96], [1, 96], "із першого в другий");
    plan(A, "Оля", [1, 48], [1, 192], "у другому");
    plan(A, "Оля", [1, 0], [3, 48], "з другого далі");
    change(A, () => joinRow(A, 1));
    expect(spans(A, "Оля")).toEqual([`0:96-0:${12 * 48} · із першого в другий`, "1:0-2:48 · з другого далі"]);
  });

  it("акорди над словами склеїлись зі словами — задуми рядка лишаються на ньому", () => {
    const { A } = makePair([{ chords: "| Am F |", words: "Ти святий" }, bar("Господь")]);
    plan(A, "Оля", [0, 96], [1, 96], "крізь");
    change(A, () => mergeLine(A, 1));
    // Акорди стали словами — рядок без тактів: задум на ньому, з його початку.
    expect(spans(A, "Оля")).toEqual(["0:0-1:96 · крізь"]);
  });

  it("видалили рядок кінця — кінцем стає кінець останнього живого перед ним (`SONG-113`)", () => {
    const { A } = makePair(FOUR);
    setBars(A, 1, 16);
    plan(A, "Оля", [0, 0], [2, 96], "крізь");
    change(A, () => dropRow(A, 2));
    expect(spans(A, "Оля")).toEqual([`0:0-1:${2 * BAR} · крізь`]);
  });

  it("видалили кілька рядків разом із кінцем — так само", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [0, 0], [2, 96], "крізь");
    change(A, () => {
      dropRow(A, 2);
      dropRow(A, 1);
    });
    expect(spans(A, "Оля")).toEqual([`0:0-0:${BAR} · крізь`]);
  });

  it("видалили рядок початку — задум починається з наступного живого; видалили всі його рядки — зникає", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [1, 96], [2, 96], "крізь");
    change(A, () => dropRow(A, 1));
    expect(spans(A, "Оля")).toEqual(["1:0-1:96 · крізь"]);
    change(A, () => dropRow(A, 1));
    expect(spans(A, "Оля")).toEqual([]);
  });

  it("вкоротили рядок — задум до кінця рядка; подовжили — повернувся; пофарбоване до кінця — іде за довжиною (`SONG-115`)", () => {
    const { A } = makePair(FOUR);
    setBars(A, 0, 16);
    plan(A, "Оля", [0, 96], [0, BAR + 192], "хвіст");
    paint(A, [1], "calm");
    setBars(A, 0, 8);
    expect(spans(A, "Оля")).toEqual([`0:96-0:${BAR} · хвіст`]);
    setBars(A, 0, 16);
    expect(spans(A, "Оля")).toEqual([`0:96-0:${BAR + 192} · хвіст`]);
    setBars(A, 1, 12);
    expect(spans(A)).toEqual([`1:0-1:${12 * 48} calm`]);
  });
});

describe("одночасно й undo", () => {
  it("без мережі обоє фарбують той самий рядок різним — сходяться в один видимий колір; інші рядки кожного цілі", () => {
    const net = makePair(SEED);
    net.unlink();
    paint(net.A, [0, 1], "calm");
    paint(net.B, [1, 2], "loud", null, "Герман");
    net.link();
    expect(colors(net.A)).toEqual(colors(net.B));
    expect(colors(net.A)[0]).toBe("calm");
    expect(colors(net.A)[2]).toBe("loud");
    expect(["calm", "loud"]).toContain(colors(net.A)[1]);
  });

  it("мазок по рядку, який тим часом склеїли, — рядка вже немає, фарба його пропускає; обидва бачать однаково", () => {
    const net = makePair(SEED);
    net.unlink();
    paint(net.A, [0], "calm");
    paint(net.A, [1], "loud");
    change(net.B, () => joinRow(net.B, 1));
    net.link();
    expect(spans(net.A)).toEqual(spans(net.B));
    expect(colors(net.A)).toEqual(["calm", null]);
  });

  it("один склеює рядок кінця, поки інший ставить задум до нього — кінець у склеєному рядку", () => {
    const net = makePair(FOUR);
    net.unlink();
    plan(net.A, "Оля", [0, 0], [2, 96], "крізь");
    change(net.B, () => joinRow(net.B, 2));
    net.link();
    expect(spans(net.A, "Оля")).toEqual(spans(net.B, "Оля"));
    expect(spans(net.A, "Оля")).toEqual([`0:0-1:${BAR} · крізь`]);
  });

  it("undo видалення рядка кінця повертає кінець на місце (маркер — новим елементом)", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [0, 0], [2, 96], "крізь");
    const um = new Y.UndoManager(A.text, { trackedOrigins: new Set(["me"]), captureTimeout: 0 });
    A.doc.transact(() => dropRow(A, 2), "me");
    expect(spans(A, "Оля")).toEqual([`0:0-1:${BAR} · крізь`]);
    um.undo();
    expect(spans(A, "Оля")).toEqual(["0:0-2:96 · крізь"]);
  });
});

describe("місток", () => {
  it("мазок — один крок undo; undo і redo повертають фарбу", async () => {
    const { net, A } = setup(WORDS);
    A.paint(linesOf(net.A), "loud", null, "Оля");
    await tick();
    A.paint(linesOf(net.A).slice(0, 1), "calm", null, "Оля");
    expect(colors(net.B)).toEqual(["calm", "loud", "loud"]);
    A.view.undo();
    expect(colors(net.B)).toEqual(["loud", "loud", "loud"]);
    A.view.undo();
    expect(colors(net.B)).toEqual([null, null, null]);
    A.view.redo();
    expect(colors(net.B)).toEqual(["loud", "loud", "loud"]);
  });

  it("мазок одразу після друку — окремий крок: undo знімає фарбу, а надруковане лишає", async () => {
    const { net, A } = setup(WORDS);
    at(A, 0, 0);
    A.view.insertText("О ");
    A.paint(linesOf(net.A), "loud", null, "Оля");
    A.view.undo();
    expect(colors(net.A)).toEqual([null, null, null]);
    expect(linesOf(net.A).length).toBe(3);
    expect(A.view.children.length).toBe(3);
    await tick();
  });

  it("моє undo не знімає фарби Германа", () => {
    const { net, A, B } = setup(WORDS);
    A.paint(linesOf(net.A).slice(0, 1), "loud", null, "Оля");
    B.paint(linesOf(net.B).slice(1, 2), "calm", null, "Герман");
    A.view.undo();
    expect(colors(net.B)).toEqual([null, "calm", null]);
  });
});

describe("записане до 2026-12-05", () => {
  /** Пісня з динамікою на маркерах — так її зберігав старий редактор. */
  const legacy = () => {
    const net = makePair(FOUR);
    change(net.A, () => {
      const lines = linesOf(net.A);
      lines[0].set("dynamics", "calm");
      lines[1].set("dynamics", "calm");
      lines[3].set("dynamics", "loud");
      lines.forEach((line, i) => line.set("dynamicsBy", new Y.Map<string>(i < 2 ? [["Оля", "active"]] : [])));
    });
    return net;
  };

  it("колір рядків стає задумами: рядки поспіль одного кольору — один задум; з маркерів він зникає (`SONG-118`)", () => {
    const { A } = legacy();
    expect(legacyDynamics(linesOf(A))).toBe(true);
    change(A, () => upgradeDynamics(A));
    expect(legacyDynamics(linesOf(A))).toBe(false);
    expect(spans(A)).toEqual([`0:0-1:${BAR} calm`, `3:0-3:${BAR} loud`]);
    expect(spans(A, "Оля")).toEqual([`0:0-1:${BAR} active`]);
    // Пофарбоване до кінця рядка — і після зміни довжини.
    expect(resolvePlans(A, null)[0].plan.end.tick).toBe(LINE_END);
  });

  it("двоє переносять ту саму пісню одночасно — задуми не двояться", () => {
    const net = legacy();
    net.unlink();
    change(net.A, () => upgradeDynamics(net.A));
    change(net.B, () => upgradeDynamics(net.B));
    net.link();
    expect(spans(net.A)).toEqual([`0:0-1:${BAR} calm`, `3:0-3:${BAR} loud`]);
    expect(spans(net.B)).toEqual(spans(net.A));
    expect(plansMap(net.A.doc).size).toBe(3);
  });

  it("засів пісні з кольором рядків — одразу задуми", () => {
    const { A } = makePair([
      { ...bar("Перший"), dynamics: "calm" },
      { ...bar("Другий"), dynamics: "calm" },
      { ...bar("Третій"), dynamicsBy: { Оля: "loud" } },
    ]);
    expect(spans(A)).toEqual([`0:0-1:${BAR} calm`]);
    expect(spans(A, "Оля")).toEqual([`2:0-2:${BAR} loud`]);
    expect(legacyDynamics(linesOf(A))).toBe(false);
  });
});
