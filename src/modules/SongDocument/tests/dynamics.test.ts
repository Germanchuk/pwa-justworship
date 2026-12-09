/**
 * Динаміка — задуми на доріжках динаміки (`SONG-66`…, `SONG-100`…): загальна й
 * учасників, фарбування цілими рядками, задуми крізь рядки, Enter,
 * склеювання й видалення рядків, одночасні правки, undo мазка, перенесення
 * старої динаміки з маркерів.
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
  linesOf,
  LINE_END,
  mergeLine,
  movePlan,
  newPlanSpan,
  placeAt,
  placePlan,
  resizePlan,
  paintLines,
  plansMap,
  removeLine,
  resolvePlans,
  setLineLength,
  setPlanSpan,
  Song,
  songTick,
  splitLine,
  updatePlan,
  upgradeDynamics,
} from "../model";
import { change, makePair } from "./harness";
import { at, setup, tick } from "./testKit";

/** Такт `4/4` у тіках (384 на цілу ноту) — довжина нового рядка. */
const BAR = 384;
const SEED = [{ words: "Ти святий" }, { words: "Господь" }, { words: "Алилуя" }];
const FOUR = [{ words: "Ти святий, Господь" }, { words: "Твоє світло" }, { words: "Серед ночі" }, { words: "Сяє нам" }];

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
    const { A } = makePair([{ words: "Ти святий" }, { words: "" }, { words: "/Приспів" }, { words: "Господь" }]);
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
    const { A } = makePair(SEED);
    paint(A, [1], "calm");
    change(A, () => eraseIn(A, 1, 0, "Господь".length));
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
    const { A } = makePair([{ words: "Перший" }, { words: "" }, { words: "/Приспів" }, { words: "Другий" }]);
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

  it("на доріжці в один момент — один задум: новий не налазить на наступний, у зайнятому місці не ставиться (`SONG-105`)", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [1, 96], [1, 288], "далі");
    let id: string | null = null;
    change(A, () => (id = placePlan(A, "Оля", { ln: 0, tick: 288 }, "Оля")));
    expect(id).not.toBeNull();
    expect(spans(A, "Оля")).toEqual(["0:288-1:96 ·", "1:96-1:288 · далі"]);
    change(A, () => (id = placePlan(A, "Оля", { ln: 1, tick: 192 }, "Оля")));
    expect(id).toBeNull();
    // На іншій доріжці той самий момент вільний.
    change(A, () => (id = placePlan(A, null, { ln: 1, tick: 192 }, "Оля")));
    expect(spans(A, null)).toEqual(["1:192-2:192 ·"]);
  });

  it("перенесений задум перескакує сусідів — на вільне місце під курсором, впритул до сусіда (`SONG-121`)", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [0, 0], [0, 192], "перший");
    const id = plan(A, "Оля", [1, 0], [1, 192], "другий");
    plan(A, "Оля", [2, 0], [2, 96], "третій");
    change(A, () => movePlan(A, id, { ln: 3, tick: 0 }));
    expect(spans(A, "Оля")[2]).toBe("3:0-3:192 · другий");
    // Курсор на вільному місці, а початок налазить на сусіда — стає впритул до нього.
    change(A, () => movePlan(A, id, { ln: 2, tick: 48 }, { ln: 2, tick: 144 }));
    expect(spans(A, "Оля")[2]).toBe("2:96-2:288 · другий");
  });

  it("вільне місце під курсором замале — задум лишається, де був", () => {
    const { A } = makePair(FOUR);
    const id = plan(A, "Оля", [1, 0], [1, 192], "другий");
    plan(A, "Оля", [2, 0], [2, 96], "третій");
    plan(A, "Оля", [2, 192], [3, BAR], "четвертий");
    change(A, () => movePlan(A, id, { ln: 2, tick: 96 }, { ln: 2, tick: 144 }));
    expect(spans(A, "Оля")[0]).toBe("1:0-1:192 · другий");
  });

  it("відпустили над задумом тієї самої тривалості — міняються місцями, і в усіх (`SONG-121`)", () => {
    const net = makePair(FOUR);
    plan(net.A, "Оля", [0, 288], [1, 96], "перший");
    const id = plan(net.A, "Оля", [2, 0], [2, 192], "другий");
    change(net.A, () => movePlan(net.A, id, { ln: 0, tick: 240 }, { ln: 1, tick: 0 }));
    expect(spans(net.A, "Оля")).toEqual(["0:288-1:96 · другий", "2:0-2:192 · перший"]);
    expect(spans(net.B, "Оля")).toEqual(spans(net.A, "Оля"));
  });

  it("відпустили над задумом іншої тривалості — нічого не змінилось", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [0, 0], [0, 96], "короткий");
    const id = plan(A, "Оля", [2, 0], [2, 192], "довгий");
    change(A, () => movePlan(A, id, { ln: 0, tick: 0 }, { ln: 0, tick: 48 }));
    expect(spans(A, "Оля")).toEqual(["0:0-0:96 · короткий", "2:0-2:192 · довгий"]);
  });

  it("край тягнеться лише до сусіднього задуму доріжки", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [0, 0], [0, 192], "перший");
    const id = plan(A, "Оля", [1, 0], [1, 192], "другий");
    plan(A, "Оля", [2, 96], [2, 192], "третій");
    change(A, () => resizePlan(A, id, { ln: 0, tick: 96 }, { ln: 2, tick: 288 }));
    expect(spans(A, "Оля")[1]).toBe("0:192-2:96 · другий");
  });

  it("задум на цілі рядки переноситься тією самою тривалістю; порожні рядки й примітки часу не мають", () => {
    const { A } = makePair([{ words: "Перший" }, { words: "Другий" }, { words: "" }, { words: "/Приспів" }, { words: "Третій" }]);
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
    change(A, () => splitLine(A, { line: 0, offset: 3 }));
    expect(colors(A)).toEqual(["calm", "calm", null, null]);
    expect(colors(A, "Оля")).toEqual(["loud", "loud", null, null]);
  });

  it("Enter посеред задуму, що закінчується посеред рядка, — задум той самий", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [0, 96], [1, 96], "крізь");
    change(A, () => splitLine(A, { line: 0, offset: 4 }));
    expect(spans(A, "Оля")).toEqual(["0:96-2:96 · крізь"]);
    change(A, () => splitLine(A, { line: 2, offset: 3 }));
    expect(spans(A, "Оля")).toEqual(["0:96-2:96 · крізь"]);
  });

  it("склеювання рядків пісні — другий зникає разом зі своєю довжиною й задумами в ньому (ADR-0013)", () => {
    const { A } = makePair(SEED);
    paint(A, [0], "calm");
    paint(A, [1], "loud");
    change(A, () => mergeLine(A, 1));
    expect(colors(A)).toEqual(["calm", null]);
    expect(spans(A)).toEqual([`0:0-0:${BAR} calm`]);
    expect(layout(A)[0].line.get("length")).toBeUndefined();
  });

  it("склеювання: задум, що закінчувався в другому рядку, — до кінця першого; що починався в ньому — з наступного", () => {
    const { A } = makePair(FOUR);
    change(A, () => setLineLength(layout(A)[0].line, 12)); // такт і 4/8
    plan(A, "Оля", [0, 96], [1, 96], "із першого в другий");
    plan(A, "Оля", [1, 48], [1, 192], "у другому");
    plan(A, "Оля", [1, 0], [3, 48], "з другого далі");
    change(A, () => mergeLine(A, 1));
    expect(spans(A, "Оля")).toEqual([`0:96-0:${12 * 48} · із першого в другий`, "1:0-2:48 · з другого далі"]);
  });

  it("акорди над словами склеїлись зі словами — задуми рядка лишаються на ньому", () => {
    const { A } = makePair([{ chords: "Am  F", words: "Ти святий" }, { words: "Господь" }]);
    plan(A, "Оля", [0, 96], [1, 96], "крізь");
    change(A, () => mergeLine(A, 1));
    expect(spans(A, "Оля")).toEqual(["0:96-1:96 · крізь"]);
  });

  it("видалили рядок кінця — кінцем стає кінець останнього живого перед ним (`SONG-113`)", () => {
    const { A } = makePair(FOUR);
    change(A, () => setLineLength(layout(A)[1].line, 16));
    plan(A, "Оля", [0, 0], [2, 96], "крізь");
    change(A, () => removeLine(A, 2));
    expect(spans(A, "Оля")).toEqual([`0:0-1:${2 * BAR} · крізь`]);
  });

  it("видалили кілька рядків разом із кінцем — так само", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [0, 0], [2, 96], "крізь");
    change(A, () => {
      removeLine(A, 2);
      removeLine(A, 1);
    });
    expect(spans(A, "Оля")).toEqual([`0:0-0:${BAR} · крізь`]);
  });

  it("видалили рядок початку — задум починається з наступного живого; видалили всі його рядки — зникає", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [1, 96], [2, 96], "крізь");
    change(A, () => removeLine(A, 1));
    expect(spans(A, "Оля")).toEqual(["1:0-1:96 · крізь"]);
    change(A, () => removeLine(A, 1));
    expect(spans(A, "Оля")).toEqual([]);
  });

  it("вкоротили рядок — задум до кінця рядка; подовжили — повернувся; пофарбоване до кінця — іде за довжиною (`SONG-115`)", () => {
    const { A } = makePair(FOUR);
    change(A, () => setLineLength(layout(A)[0].line, 16));
    plan(A, "Оля", [0, 96], [0, BAR + 192], "хвіст");
    paint(A, [1], "calm");
    change(A, () => setLineLength(layout(A)[0].line, 8));
    expect(spans(A, "Оля")).toEqual([`0:96-0:${BAR} · хвіст`]);
    change(A, () => setLineLength(layout(A)[0].line, 16));
    expect(spans(A, "Оля")).toEqual([`0:96-0:${BAR + 192} · хвіст`]);
    change(A, () => setLineLength(layout(A)[1].line, 12));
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
    change(net.B, () => mergeLine(net.B, 1));
    net.link();
    expect(spans(net.A)).toEqual(spans(net.B));
    expect(colors(net.A)).toEqual(["calm", null]);
  });

  it("один склеює рядок кінця, поки інший ставить задум до нього — кінець у склеєному рядку", () => {
    const net = makePair(FOUR);
    net.unlink();
    plan(net.A, "Оля", [0, 0], [2, 96], "крізь");
    change(net.B, () => mergeLine(net.B, 2));
    net.link();
    expect(spans(net.A, "Оля")).toEqual(spans(net.B, "Оля"));
    expect(spans(net.A, "Оля")).toEqual([`0:0-1:${BAR} · крізь`]);
  });

  it("undo видалення рядка кінця повертає кінець на місце (маркер — новим елементом)", () => {
    const { A } = makePair(FOUR);
    plan(A, "Оля", [0, 0], [2, 96], "крізь");
    const um = new Y.UndoManager(A.text, { trackedOrigins: new Set(["me"]), captureTimeout: 0 });
    A.doc.transact(() => removeLine(A, 2), "me");
    expect(spans(A, "Оля")).toEqual([`0:0-1:${BAR} · крізь`]);
    um.undo();
    expect(spans(A, "Оля")).toEqual(["0:0-2:96 · крізь"]);
  });
});

describe("місток", () => {
  it("мазок — один крок undo; undo і redo повертають фарбу", async () => {
    const { net, A } = setup(SEED);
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
    const { net, A } = setup(SEED);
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
    const { net, A, B } = setup(SEED);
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
    const { A } = makePair([{ words: "Перший", dynamics: "calm" }, { words: "Другий", dynamics: "calm" }, { words: "Третій", dynamicsBy: { Оля: "loud" } }]);
    expect(spans(A)).toEqual([`0:0-1:${BAR} calm`]);
    expect(spans(A, "Оля")).toEqual([`2:0-2:${BAR} loud`]);
    expect(legacyDynamics(linesOf(A))).toBe(false);
  });
});
