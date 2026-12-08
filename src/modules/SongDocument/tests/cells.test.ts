/** Клітинкові доріжки (ADR-0008): сітка, текст ↔ клітинки, друк за синтаксисом, такти, склеювання, вставка. */
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { change, makePair } from "./harness";
import { planGeometry } from "../editor/strip/planGeometry";
import {
  addLane,
  addNote,
  ALL,
  barSizes,
  cellAt,
  cellSpan,
  copySpan,
  movePianoNote,
  noteValue,
  pianoNote,
  putPianoNote,
  lineTicks,
  pasteSpan,
  PIANO_ROWS,
  pianoMidi,
  noteLength,
  writeSung,
  recognizeCells,
  toggleCell,
  endOf,
  hiddenPastEnd,
  lengthLabel,
  lineLength,
  CellAt,
  CellKind,
  eraseCell,
  insertPlainText,
  layout,
  linesOf,
  mergeLine,
  parseCells,
  readZoom,
  resolveNotes,
  setLineLength,
  renderCells,
  scaleOf,
  Song,
  stepsPerBar,
  stepsPerBeat,
  typeCell,
  upgradeCajon,
  upgradeGrid,
  placeCells,
  writeMeta,
  writeZoom,
} from "../model";

/** Масштаб виду в `4/4`: за замовчуванням 1/16. */
const sc = (kind: CellKind, zoom = 16, ts = "4/4") => scaleOf(kind, ts, zoom);

/** `n` прочерків — порожні кроки. */
const d = (n: number) => "-".repeat(n);
/** Рядок табу: струна, потім такт — `[крок, лад]…` на 16 кроках (з 0). */
const tabLine = (name: string, ...frets: [number, string][]) => {
  let out = "";
  for (let s = 0; s < 16; s++) out += frets.find(([at]) => at === s)?.[1] ?? "-";
  return `${name}|${out}|`;
};

/** Кахон текстом: `bars` тактів; удари — кроки від початку рядка (з 0) на лініях B, T, H, M. */
const cajon = (bars: number, hits: { B?: number[]; T?: number[]; H?: number[]; M?: number[] } = {}, steps = 16) =>
  (["B", "T", "H", "M"] as const).map(
    (row) =>
      `${row}|${Array.from({ length: bars }, (_, b) => Array.from({ length: steps }, (_, s) => (hits[row]?.includes(b * steps + s) ? "o" : "-")).join("")).join("|")}|`,
  );
const slotOf = (song: Song, ln: number, id: string) => linesOf(song)[ln].get(id) as Y.Map<unknown>;
const text = (song: Song, ln: number, id: string, kind: CellKind, scale = sc(kind), ts = "4/4") => {
  const slot = slotOf(song, ln, id);
  const cells = slot.get("cells") as Y.Map<string>;
  return renderCells(kind, cells.entries(), barSizes(lineLength(linesOf(song)[ln], ts), ts, scale), scale);
};
const lengthTo = (song: Song, ln: number, eighths: number) => change(song, () => setLineLength(linesOf(song)[ln], eighths));
const cellsJSON = (song: Song, ln: number, id: string) => (slotOf(song, ln, id).get("cells") as Y.Map<string>).toJSON();
/** Пісня з однією доріжкою виду `kind`; `type` друкує рядок символів із кроку 0. */
function withLane(kind: CellKind, seed = [{ words: "Ти святий" }, { words: "Господь" }]) {
  const net = makePair(seed);
  let id = "";
  change(net.A, () => (id = addLane(net.A, kind, linesOf(net.A))));
  const type = (chars: string, ln = 0, from: CellAt = { step: 0, string: 0 }, zoom = 16) => {
    let at = from;
    let prev: string | null = null;
    change(net.A, () =>
      [...chars].forEach((ch) => {
        const scale = sc(kind, zoom);
        const end = endOf(barSizes(lineLength(linesOf(net.A)[ln], "4/4"), "4/4", scale), scale); // як у редакторі: до кінця рядка
        at = typeCell(kind, slotOf(net.A, ln, id), scale, at, ch, prev, end);
        prev = ch;
      }),
    );
    return at;
  };
  return { net, id, type };
}

describe("сітка", () => {
  it("крок — шістнадцята: 4/4 → 16, 3/4 → 12, 6/8 → 12, 12/8 → 24", () => {
    expect(["4/4", "3/4", "6/8", "12/8", "2/2"].map(stepsPerBar)).toEqual([16, 12, 12, 24, 16]);
  });

  it("доля для смуг: одиниця знаменника, у 6/8, 9/8, 12/8 — три вісімки", () => {
    expect(["4/4", "3/4", "2/2", "6/8", "12/8", "7/8"].map(stepsPerBeat)).toEqual([4, 4, 8, 6, 6, 2]);
  });

  it("довжина — рядка, у вісімках: за замовчуванням один такт, однакова в усіх доріжок; неповний такт — свої вісімки", () => {
    const { net, id, type } = withLane("cajon");
    let tab = "";
    change(net.A, () => (tab = addLane(net.A, "tab", linesOf(net.A))));
    expect(lineLength(linesOf(net.B)[0], "4/4")).toBe(8);
    expect(text(net.B, 0, id, "cajon")).toEqual(cajon(1));
    lengthTo(net.A, 0, 24);
    type("B", 0, { step: 32, string: 0 });
    expect(text(net.B, 0, id, "cajon")).toEqual(cajon(3, { B: [32] }));
    expect(text(net.B, 0, tab, "tab")[0]).toBe(`e|${d(16)}|${d(16)}|${d(16)}|`);
    lengthTo(net.A, 0, 12); // такт і половина
    expect(text(net.B, 0, id, "cajon")[0]).toBe(`B|${d(16)}|${d(8)}|`);
    expect(lengthLabel(12, "4/4")).toBe("1 такт + 4/8");
  });

  it("укоротили — те, що за кінцем, сховане, а не стерте; подовжили — знову видно", () => {
    const { net, id, type } = withLane("cajon");
    lengthTo(net.A, 0, 16);
    type("T", 0, { step: 20, string: 0 });
    lengthTo(net.A, 0, 9); // такт і вісімка: 20-й крок за кінцем
    expect(text(net.B, 0, id, "cajon")[1]).toBe(`T|${d(16)}|--|`);
    expect(hiddenPastEnd(linesOf(net.B)[0], "4/4")).toBe(true);
    lengthTo(net.A, 0, 16);
    expect(text(net.B, 0, id, "cajon")).toEqual(cajon(2, { T: [20] }));
    expect(hiddenPastEnd(linesOf(net.B)[0], "4/4")).toBe(false);
  });

  it("клітинки, записані вісімками (слот без `grid`), перераховуються: крок вісімки — перша з її шістнадцятих", () => {
    const { net, id } = withLane("tab");
    change(net.A, () => {
      const slot = slotOf(net.A, 0, id);
      slot.delete("grid");
      const cells = slot.get("cells") as Y.Map<string>;
      cells.set("1.1/6", "3");
      cells.set("1.4/2", "12");
      cells.set("2.8/1", "x");
    });
    change(net.A, () => upgradeGrid(slotOf(net.A, 0, id), "tab"));
    expect((slotOf(net.B, 0, id).get("cells") as Y.Map<string>).toJSON()).toEqual({ "1.1/6": "3", "1.145/2": "12", "2.337/1": "x" });
    expect(slotOf(net.B, 0, id).get("grid")).toBe(384);
  });

  it("тридцять другі → тіки: без втрат, кожна на свій тік; 1/128 — точно", () => {
    const { net, id } = withLane("tab");
    change(net.A, () => {
      const slot = slotOf(net.A, 0, id);
      slot.set("grid", 32);
      const cells = slot.get("cells") as Y.Map<string>;
      cells.set("1.1/1", "3");
      cells.set("1.2/1", "5");
      cells.set("1.3/1", "7");
    });
    change(net.A, () => upgradeGrid(slotOf(net.A, 0, id), "tab"));
    expect((slotOf(net.B, 0, id).get("cells") as Y.Map<string>).toJSON()).toEqual({ "1.1/1": "3", "1.13/1": "5", "1.25/1": "7" });
  });

  it("прямокутник старої сітки тягнеться на всі свої кроки", () => {
    const { net, id } = withLane("blocks");
    change(net.A, () => {
      const slot = slotOf(net.A, 0, id);
      slot.delete("grid");
      const cells = slot.get("cells") as Y.Map<string>;
      ["Am", "-", "-", "-", "F", "-", "G"].forEach((v, i) => cells.set(`1.${i + 1}`, v)); // |Am------F---G...|
    });
    change(net.A, () => upgradeGrid(slotOf(net.A, 0, id), "blocks"));
    expect(text(net.B, 0, id, "blocks")).toEqual([`|Am${d(6)}F${d(3)}G-..|`]);
  });
});

describe("кахон", () => {
  it("кожен удар на своїй лінії; B / T / H / M (стара g — хет) — на свою лінію, o — на лінію курсора, «-» стирає; курсор стоїть", () => {
    const { net, id, type } = withLane("cajon");
    expect(type("B", 0, { step: 0, string: 0 })).toEqual({ step: 0, string: 0 });
    type("Tg", 0, { step: 4, string: 0 }); // два удари разом; g — хет
    type("o", 0, { step: 8, string: 2 });
    type("o-", 0, { step: 12, string: 1 });
    type("m", 0, { step: 14, string: 0 });
    expect(text(net.B, 0, id, "cajon")).toEqual(cajon(1, { B: [0], T: [4], H: [4, 8], M: [14] }));
  });

  it("кахон однією лінією (до 2026-10-22) розкладається по лініях — і в пісні, і з буфера", () => {
    const { net, id } = withLane("cajon");
    change(net.A, () => {
      const slot = slotOf(net.A, 0, id);
      slot.set("grid", 16); // так лежить записане тоді: шістнадцятими
      const cells = slot.get("cells") as Y.Map<string>;
      ["1.1", "1.5", "1.7"].forEach((key, i) => cells.set(key, "BTg"[i]));
    });
    change(net.A, () => {
      upgradeCajon(slotOf(net.A, 0, id));
      upgradeGrid(slotOf(net.A, 0, id), "cajon");
    });
    expect(text(net.B, 0, id, "cajon")).toEqual(cajon(1, { B: [0], T: [4], H: [6] })); // g — хет
    expect(parseCells("cajon", [`|B---T-g${d(9)}|`], sc("cajon"))!.cells).toEqual({ "1.1/1": "o", "1.97/2": "o", "1.145/3": "o" });
  });
});

describe("таби", () => {
  it("навігація ручна: друк лишає курсор на місці, цифри поспіль — один лад; x — заглушена; «-» стирає", () => {
    const { net, id, type } = withLane("tab");
    expect(type("3", 0, { step: 0, string: 5 })).toEqual({ step: 0, string: 5 }); // E, 3-й лад
    type("12", 0, { step: 2, string: 1 });
    type("x", 0, { step: 4, string: 0 });
    type("7-", 0, { step: 6, string: 2 });
    // Крок 2 завширшки два символи (лад 12) — на всіх струнах; «7-» на G: «-» стер сімку.
    expect(text(net.B, 0, id, "tab")).toEqual([
      `e|-----x${d(11)}|`,
      `B|--12--${d(11)}|`,
      `G|${d(17)}|`,
      `D|${d(17)}|`,
      `A|${d(17)}|`,
      `E|3${d(16)}|`,
    ]);
  });

  it("порожній крок — один прочерк; крок із двозначним ладом — два символи на всіх струнах", () => {
    const { net, id, type } = withLane("tab");
    type("12", 0, { step: 2, string: 1 });
    const [e, B] = text(net.B, 0, id, "tab");
    expect(B).toBe(`B|--12${d(13)}|`);
    expect(e).toBe(`e|----${d(13)}|`);
    expect(B.length).toBe(2 + 17 + 1);
  });

  it("лад понад 24 не складається: наступна цифра починає новий; Backspace скорочує лад на цифру", () => {
    const { net, id, type } = withLane("tab");
    type("125", 0, { step: 0, string: 0 });
    const cells = () => (slotOf(net.B, 0, id).get("cells") as Y.Map<string>).toJSON();
    expect(cells()).toEqual({ "1.1/1": "5" });
    type("21", 0, { step: 0, string: 0 });
    change(net.A, () => eraseCell("tab", slotOf(net.A, 0, id), sc("tab"), { step: 0, string: 0 }, true));
    expect(cells()).toEqual({ "1.1/1": "2" });
  });

  it("текст табів ↔ клітинки — туди й назад той самий; табулатура з сайту з іншою шириною теж лягає", () => {
    const lines = [tabLine("e"), tabLine("B", [6, "1"]), tabLine("G", [4, "0"]), tabLine("D", [2, "2"]), tabLine("A", [0, "3"]), tabLine("E")];
    const parsed = parseCells("tab", lines, sc("tab"))!;
    expect(parsed.cells).toEqual({ "1.145/2": "1", "1.97/3": "0", "1.49/4": "2", "1.1/5": "3" });
    expect(renderCells("tab", Object.entries(parsed.cells), parsed.bars, sc("tab"))).toEqual(lines);
    const site = ["e|--------|", "B|---1----|", "G|--0-----|", "D|-2------|", "A|3-------|", "E|--------|"];
    expect(parseCells("tab", site, sc("tab"))!.cells).toEqual(parsed.cells);
  });

  it("двозначний лад у тексті займає одну колонку — решта кроків не зсуваються", () => {
    const { net, id, type } = withLane("tab");
    type("12", 0, { step: 2, string: 1 });
    type("3", 0, { step: 15, string: 5 });
    const shown = text(net.B, 0, id, "tab");
    const parsed = parseCells("tab", shown, sc("tab"))!;
    expect(parsed.cells).toEqual({ "1.49/2": "12", "1.361/6": "3" });
  });

  it("кроки копіюються в інше місце всіма струнами: записане там на довжину копії стерто, за кінцем рядка — відкинуто", () => {
    const { net, id, type } = withLane("tab");
    type("3", 0, { step: 0, string: 5 });
    type("5", 0, { step: 1, string: 1 });
    type("7", 1, { step: 4, string: 0 }); // стане під вставку — зітреться
    const [from] = cellSpan(sc("tab"), 0);
    const [, to] = cellSpan(sc("tab"), 1);
    const clip = copySpan("tab", slotOf(net.A, 0, id), from, to, "4/4");
    const at = (ln: number, step: number) => change(net.A, () => pasteSpan(slotOf(net.A, ln, id), cellSpan(sc("tab"), step)[0], clip, lineTicks(linesOf(net.A)[ln], "4/4"), "4/4"));
    at(1, 4);
    at(1, 15); // другий крок копії — за кінцем рядка
    expect(cellsJSON(net.B, 1, id)).toEqual({ "1.97/6": "3", "1.121/2": "5", "1.361/6": "3" });
    expect(cellsJSON(net.B, 0, id)).toEqual({ "1.1/6": "3", "1.25/2": "5" }); // звідки копіювали — як було
  });
});

describe("прямокутники", () => {
  it("назва відкриває прямокутник, «-» тягне, «.» — порожньо; текст ↔ клітинки", () => {
    const { net, id, type } = withLane("blocks");
    type("Am------");
    lengthTo(net.A, 0, 16);
    type("F---G...", 0, { step: 16, string: 0 });
    const shown = [`|Am------${".".repeat(8)}|F---G${".".repeat(11)}|`];
    expect(text(net.B, 0, id, "blocks")).toEqual(shown);
    const parsed = parseCells("blocks", shown, sc("blocks"))!;
    expect(renderCells("blocks", Object.entries(parsed.cells), parsed.bars, sc("blocks"))).toEqual(shown);
  });

  it("Backspace: стирає крок, а на порожньому — попередній", () => {
    const { net, id, type } = withLane("blocks");
    const at = type("C---");
    change(net.A, () => eraseCell("blocks", slotOf(net.A, 0, id), sc("blocks"), at, true));
    expect(text(net.B, 0, id, "blocks")).toEqual([`|C--${".".repeat(13)}|`]);
  });
});

describe("склеювання рядків", () => {
  it("клітинки другого рядка дописуються після тактів першого", () => {
    const { net, id, type } = withLane("cajon");
    type("B", 0, { step: 0, string: 0 });
    type("T", 0, { step: 4, string: 0 });
    type("B", 1, { step: 1, string: 0 });
    type("T", 1, { step: 2, string: 0 });
    change(net.A, () => mergeLine(net.A, 1));
    expect(layout(net.B).map((l) => l.words)).toEqual(["Ти святийГосподь"]);
    expect(text(net.B, 0, id, "cajon")).toEqual(cajon(2, { B: [0, 17], T: [4, 18] }));
    expect(lineLength(linesOf(net.B)[0], "4/4")).toBe(16);
  });

  it("перший рядок з неповним тактом — другий дописується одразу після нього; довжина — сума", () => {
    const { net, id, type } = withLane("cajon");
    lengthTo(net.A, 0, 12); // такт і половина
    type("B", 0, { step: 0, string: 0 });
    type("T", 1, { step: 0, string: 0 });
    change(net.A, () => mergeLine(net.A, 1));
    expect(lineLength(linesOf(net.B)[0], "4/4")).toBe(20); // два такти й половина
    const [B, T] = text(net.B, 0, id, "cajon");
    expect(B).toBe(`B|o${d(15)}|${d(16)}|${d(8)}|`);
    expect(T).toBe(`T|${d(16)}|${d(8)}o${d(7)}|${d(8)}|`);
  });

  it("вставка тактів з буфера подовжує рядок під них", () => {
    const { net, id } = withLane("cajon", [{ words: "" }]);
    change(net.A, () => insertPlainText(net.A, { line: 0, lane: "words", offset: 0 }, [...cajon(2, { B: [0, 16] }), "Ти"].join("\n")));
    expect(lineLength(linesOf(net.B)[0], "4/4")).toBe(16);
    expect(text(net.B, 0, id, "cajon")).toEqual(cajon(2, { B: [0, 16] }));
  });
});

describe("вставка розпізнає доріжки і збирає їх у рядок", () => {
  const TAB = [tabLine("e"), tabLine("B", [6, "1"]), tabLine("G", [4, "0"]), tabLine("D", [2, "2"]), tabLine("A", [0, "3"]), tabLine("E")];
  const CAJON = cajon(1, { B: [0, 4], T: [2, 6], H: [7], M: [12] });

  it("таби, кахон, акорди й слова → один рядок пісні; наступні таби — новий рядок", () => {
    const { net, id: tab } = withLane("tab", [{ words: "" }]);
    let lane = "";
    change(net.A, () => (lane = addLane(net.A, "cajon", linesOf(net.A))));
    const pasted = [...TAB, ...CAJON, "C       G", "Ти святий", ...TAB, "Господь"].join("\n");
    change(net.A, () => insertPlainText(net.A, { line: 0, lane: "words", offset: 0 }, pasted));
    expect(layout(net.B).map((l) => l.words)).toEqual(["Ти святий", "Господь"]);
    expect(text(net.B, 0, tab, "tab")).toEqual(TAB);
    expect(text(net.B, 0, lane, "cajon")).toEqual(CAJON);
    expect(text(net.B, 1, tab, "tab")).toEqual(TAB);
    expect(text(net.B, 1, lane, "cajon")).toEqual(cajon(1));
  });

  it("дві доріжки табів — перші таби групи в першу, другі — в другу", () => {
    const { net, id: t1 } = withLane("tab", [{ words: "" }]);
    let t2 = "";
    change(net.A, () => (t2 = addLane(net.A, "tab", linesOf(net.A))));
    const solo = TAB.map((l) => l.replace("1", "5"));
    change(net.A, () => insertPlainText(net.A, { line: 0, lane: "words", offset: 0 }, [...TAB, ...solo, "Алилуя"].join("\n")));
    expect(layout(net.B).map((l) => l.words)).toEqual(["Алилуя"]);
    expect(text(net.B, 0, t1, "tab")).toEqual(TAB);
    expect(text(net.B, 0, t2, "tab")).toEqual(solo);
  });

  it("таби, для яких у пісні немає доріжки, лишаються словами", () => {
    const net = makePair([{ words: "" }]);
    change(net.A, () => insertPlainText(net.A, { line: 0, lane: "words", offset: 0 }, TAB.slice(0, 2).join("\n")));
    expect(layout(net.B).map((l) => l.words)).toEqual(TAB.slice(0, 2));
  });

  it("розмір 6/8 — 12 кроків у такті", () => {
    const { net, id } = withLane("cajon", [{ words: "" }]);
    change(net.A, () => writeMeta(net.A.doc, { timeSignature: "6/8" }));
    const bar = `|B--T--${d(6)}|`;
    change(net.A, () => insertPlainText(net.A, { line: 0, lane: "words", offset: 0 }, `${bar}\nТи`));
    expect(text(net.B, 0, id, "cajon", sc("cajon", 16, "6/8"), "6/8")).toEqual(cajon(1, { B: [0], T: [3] }, 12));
  });
});

describe("запис у тіках, показ у масштабі людини", () => {
  it("масштаб: комірок у такті і тіків на комірку; тріолі — точно", () => {
    expect([16, 32, 64, 128, 12, 24, 48].map((z) => sc("tab", z)).map(({ cells, tick }) => [cells, tick])).toEqual([
      [16, 24],
      [32, 12],
      [64, 6],
      [128, 3],
      [12, 32],
      [24, 16],
      [48, 8],
    ]);
    expect(sc("blocks", 64)).toMatchObject({ cells: 16, tick: 1 }); // прямокутники без масштабу
  });

  it("грубі масштаби 1/1…1/8; такт, що не ділиться на комірки (3/4 на 1/2), закінчується неповною", () => {
    expect([1, 2, 4, 8].map((z) => sc("tab", z)).map(({ cells, tick }) => [cells, tick])).toEqual([
      [1, 384],
      [2, 192],
      [4, 96],
      [8, 48],
    ]);
    const half = sc("tab", 2, "3/4");
    expect(half).toMatchObject({ cells: 2, tick: 192, ticks: 288 });
    expect([cellSpan(half, 1), cellSpan(half, 2)]).toEqual([
      [192, 288],
      [288, 480],
    ]);
    expect(cellAt(half, 288)).toBe(2);
  });

  it("задуми в 3/4 на 1/1: такт — 288 тіків, а не повна комірка; межа такту — на рисці", () => {
    const { net } = withLane("tab");
    lengthTo(net.A, 0, 12); // два такти 3/4
    const g = planGeometry(linesOf(net.B)[0], "3/4", 1, 24); // такт — риска 16 + одна комірка 24
    expect(g.width).toBe(80);
    expect([g.xOf(144), g.xOf(288), g.xOf(432)]).toEqual([25, 40, 65]);
    expect([g.tickAt(65), g.tickAt(79)]).toEqual([432, 576]); // обернене до `xOf`; кінець такту — до 288
  });

  it("у 1/4 шістнадцяті — у найближчій чверті блідо; друк у 1/4 — на долю чверті", () => {
    const { net, id, type } = withLane("tab");
    [1, 2, 3].forEach((step) => type("5", 0, { step, string: step - 1 }));
    type("7", 0, { step: 2, string: 3 }, 4);
    expect(cellsJSON(net.B, 0, id)).toEqual({ "1.25/1": "5", "1.49/2": "5", "1.73/3": "5", "1.193/4": "7" });
    const placed = placeCells("tab", (slotOf(net.B, 0, id).get("cells") as Y.Map<string>).entries(), 1, sc("tab", 4));
    expect([placed.get("0/0"), placed.get("0/1"), placed.get("1/2"), placed.get("2/3")]).toMatchObject([
      { off: 0.25 },
      { off: 0.5 },
      { off: 0.25 },
      { off: 0 },
    ]);
  });

  it("записане в 1/64 у масштабі 1/16 — у найближчій комірці, сіріше; правка 1/16 його не чіпає", () => {
    const { net, id, type } = withLane("cajon");
    type("B", 0, { step: 1, string: 0 }, 64); // одна 64-та після першої долі
    expect(cellsJSON(net.B, 0, id)).toEqual({ "1.7/1": "o" });
    const placed = placeCells("cajon", (slotOf(net.B, 0, id).get("cells") as Y.Map<string>).entries(), 1, sc("cajon"));
    expect(placed.get("0/0")).toMatchObject({ value: "o", off: 0.25 });
    change(net.A, () => eraseCell("cajon", slotOf(net.A, 0, id), sc("cajon"), { step: 0, string: 0 }, false));
    expect(cellsJSON(net.B, 0, id)).toEqual({ "1.7/1": "o" });
    change(net.A, () => eraseCell("cajon", slotOf(net.A, 0, id), sc("cajon", 64), { step: 1, string: 0 }, false));
    expect(cellsJSON(net.B, 0, id)).toEqual({});
  });

  it("дві події в одній комірці — обидві (показ кладе одна на одну), для тексту — найближча; кінець такту — перша комірка наступного", () => {
    const { net, id, type } = withLane("tab");
    lengthTo(net.A, 0, 16);
    type("3", 0, { step: 0, string: 0 }, 64);
    type("5", 0, { step: 1, string: 0 }, 64);
    type("7", 0, { step: 63, string: 0 }, 64); // остання 64-та першого такту
    const placed = placeCells("tab", (slotOf(net.B, 0, id).get("cells") as Y.Map<string>).entries(), 2, sc("tab"));
    expect(placed.get("0/0")).toEqual({ value: "3", off: 0, all: [{ value: "3", off: 0 }, { value: "5", off: 0.25 }] });
    expect(placed.get("16/0")).toMatchObject({ value: "7", off: 0.25 });
  });

  it("рівно між двома комірками — у лівій, ближчій до початку такту", () => {
    const { net, id, type } = withLane("tab");
    type("3", 0, { step: 1, string: 0 }, 32); // друга 32-га — рівно між 1-ю і 2-ю шістнадцятими
    type("5", 0, { step: 31, string: 1 }, 32); // остання 32-га такту — між останньою 16-ю і наступним тактом
    const placed = placeCells("tab", (slotOf(net.B, 0, id).get("cells") as Y.Map<string>).entries(), 2, sc("tab"));
    expect(placed.get("0/0")).toMatchObject({ value: "3", off: 0.5 });
    expect(placed.get("15/1")).toMatchObject({ value: "5", off: 0.5 });
  });

  it("1/128: друк на свій тік, у 1/16 — у своїй комірці блідо", () => {
    const { net, id, type } = withLane("tab");
    type("4", 0, { step: 1, string: 0 }, 128);
    expect(cellsJSON(net.B, 0, id)).toEqual({ "1.4/1": "4" });
    const placed = placeCells("tab", (slotOf(net.B, 0, id).get("cells") as Y.Map<string>).entries(), 1, sc("tab"));
    expect(placed.get("0/0")).toMatchObject({ value: "4", off: 0.125 });
  });

  it("тріолі: друк у масштабі 1/8 тріолі — на свій тік", () => {
    const { net, id, type } = withLane("tab");
    type("2", 0, { step: 1, string: 0 }, 12);
    expect(cellsJSON(net.B, 0, id)).toEqual({ "1.33/1": "2" });
    expect(text(net.B, 0, id, "tab", sc("tab", 12))[0]).toBe(`e|-2${d(10)}|`);
  });

  it("вставка розбирає текст у масштабі того, хто вставляє", () => {
    const { net, id } = withLane("cajon", [{ words: "" }]);
    const bars32 = cajon(1, { B: [0, 1] }, 32);
    change(net.A, () => insertPlainText(net.A, { line: 0, lane: "words", offset: 0 }, [...bars32, "Ти"].join("\n"), 32));
    expect(cellsJSON(net.B, 0, id)).toEqual({ "1.1/1": "o", "1.13/1": "o" });
  });

  it("масштаб — особистий, як капо: за ніком у пісні, за замовчуванням 1/16", () => {
    const { net } = withLane("tab");
    expect(readZoom(net.B.doc, "Оля")).toBe(16);
    change(net.A, () => writeZoom(net.A.doc, "Оля", 64));
    expect([readZoom(net.B.doc, "Оля"), readZoom(net.B.doc, "Вова")]).toEqual([64, 16]);
    change(net.A, () => writeZoom(net.A.doc, "Оля", 16));
    expect(net.B.doc.getMap("zoom").has("Оля")).toBe(false);
  });
});

describe("примітки на кроках — проміжок часу рядка", () => {
  /** Примітка на кроках `from…to` (з 0, кінець не входить) доріжки в масштабі `zoom`. */
  const noteOn = (song: Song, ln: number, id: string, kind: CellKind, from: number, to: number, zoom = 16) =>
    change(song, () =>
      addNote(song, ln, id, cellSpan(sc(kind, zoom), from)[0], cellSpan(sc(kind, zoom), to - 1)[1], {
        id: "n",
        author: "Оля",
        visibleFor: [ALL],
        color: "#F5C518",
        body: "",
      }),
    );
  const shown = (song: Song) => resolveNotes(song, [], () => true).map((n) => ({ status: n.status, line: n.line, at: n.at, quote: n.note.quote }));

  it("крок — у тіках від початку рядка; у прямокутників той самий час", () => {
    expect(cellSpan(sc("tab"), 0)).toEqual([0, 24]);
    expect(cellSpan(sc("tab"), 17)).toEqual([408, 432]); // другий такт, другий крок
    expect(cellSpan(sc("tab", 32), 1)).toEqual([12, 24]);
    expect(cellSpan(sc("blocks"), 17)).toEqual([408, 432]);
  });

  it("позначка пам'ятає час, а не комірки: в іншому масштабі — те саме місце", () => {
    const { net, id, type } = withLane("tab");
    type("3", 0, { step: 2, string: 0 });
    type("5", 0, { step: 3, string: 1 });
    noteOn(net.A, 0, id, "tab", 2, 4); // кроки 2–3 у 1/16
    expect(shown(net.B)).toEqual([{ status: "visible", line: 0, at: { line: 0, from: 48, to: 96 }, quote: "3 5" }]);
    expect([cellSpan(sc("tab", 32), 4)[0], cellSpan(sc("tab", 32), 7)[1]]).toEqual([48, 96]); // у 1/32 — кроки 4–7
  });

  it("склеювання зсуває примітки другого рядка разом із клітинками", () => {
    const { net, id, type } = withLane("cajon");
    lengthTo(net.A, 0, 12); // такт і половина
    type("B", 1, { step: 1, string: 0 });
    noteOn(net.A, 1, id, "cajon", 1, 2);
    change(net.A, () => mergeLine(net.A, 1));
    // Другий рядок почався з 12-ї вісімки: 12 · 48 тіків; крок 1 — ще 24.
    expect(shown(net.B)).toEqual([{ status: "visible", line: 0, at: { line: 0, from: 600, to: 624 }, quote: "B" }]);
  });

  it("укоротили рядок — позначене за кінцем сховане (втрачене), подовжили — повернулось", () => {
    const { net, id } = withLane("tab");
    lengthTo(net.A, 0, 16);
    noteOn(net.A, 0, id, "tab", 20, 22);
    lengthTo(net.A, 0, 8);
    expect(shown(net.B)[0].status).toBe("lost");
    lengthTo(net.A, 0, 16);
    expect(shown(net.B)[0]).toMatchObject({ status: "visible", at: { from: 480, to: 528 } });
  });
});

describe("піаніно (piano roll)", () => {
  const C4 = PIANO_ROWS.indexOf("C4");
  const E4 = PIANO_ROWS.indexOf("E4");

  it("88 клавіш від C8 до A0; C4 — MIDI 60", () => {
    expect([PIANO_ROWS.length, PIANO_ROWS[0], PIANO_ROWS[87]]).toEqual([88, "C8", "A0"]);
    expect(pianoMidi(C4)).toBe(60);
  });

  it("тап ставить ноту, тап по ній — прибирає; друк «o» — теж нота", () => {
    const { net, id, type } = withLane("piano");
    change(net.A, () => toggleCell("piano", slotOf(net.A, 0, id), sc("piano"), { step: 2, string: C4 }));
    expect(cellsJSON(net.B, 0, id)).toEqual({ [`1.49/${C4 + 1}`]: "o" });
    change(net.A, () => toggleCell("piano", slotOf(net.A, 0, id), sc("piano"), { step: 2, string: C4 }));
    expect(cellsJSON(net.B, 0, id)).toEqual({});
    type("o", 0, { step: 4, string: E4 });
    expect(cellsJSON(net.B, 0, id)).toEqual({ [`1.97/${E4 + 1}`]: "o" });
  });

  it("текстом — лише клавіші з нотами; вставка розбирає назад", () => {
    const { net, id, type } = withLane("piano");
    type("o", 0, { step: 0, string: C4 });
    type("o", 0, { step: 2, string: E4 });
    const lines = text(net.B, 0, id, "piano");
    expect(lines).toEqual([`E4|--o${d(13)}|`, `C4|o${d(15)}|`]);
    expect(recognizeCells(lines, 0)).toEqual({ kind: "piano", size: 2 });
    expect(parseCells("piano", lines, sc("piano"))!.cells).toEqual({ [`1.1/${C4 + 1}`]: "o", [`1.49/${E4 + 1}`]: "o" });
  });

  it("довга нота: «o96» звучить 96 тіків, текстом — «o===», вставка розбирає назад", () => {
    const { net, id } = withLane("piano");
    change(net.A, () => (slotOf(net.A, 0, id).get("cells") as Y.Map<string>).set(`1.1/${C4 + 1}`, "o96"));
    const lines = text(net.B, 0, id, "piano");
    expect(lines).toEqual([`C4|o===${d(12)}|`]);
    expect(parseCells("piano", lines, sc("piano"))!.cells).toEqual({ [`1.1/${C4 + 1}`]: "o96" });
    expect([noteLength("o96"), noteLength("o")]).toEqual([96, 0]);
  });

  it("довга нота через риску такту текстом не рветься", () => {
    expect(parseCells("piano", [`C4|${d(14)}o=|==${d(14)}|`], sc("piano"))!.cells).toEqual({ [`1.337/${C4 + 1}`]: "o96" });
  });

  it("тап по комірці, де ще звучить довга нота, прибирає її", () => {
    const { net, id } = withLane("piano");
    change(net.A, () => (slotOf(net.A, 0, id).get("cells") as Y.Map<string>).set(`1.1/${C4 + 1}`, "o96"));
    change(net.A, () => toggleCell("piano", slotOf(net.A, 0, id), sc("piano"), { step: 2, string: C4 }));
    expect(cellsJSON(net.B, 0, id)).toEqual({});
  });

  it("заспіване лягає замість записаного на проміжку дубля; нота, що в нього заходить, обрізається", () => {
    const { net, id } = withLane("piano");
    change(net.A, () => {
      const cells = slotOf(net.A, 0, id).get("cells") as Y.Map<string>;
      cells.set(`1.1/${C4 + 1}`, "o192"); // з початку — пів такту, заходить у дубль
      cells.set(`1.241/${E4 + 1}`, "o"); // у дублі — геть
      cells.set(`1.361/${E4 + 1}`, "o"); // за дублем — лишається
    });
    change(net.A, () => writeSung(slotOf(net.A, 0, id), 96, 336, [{ time: 144, length: 48, midi: 64 }], "4/4"));
    expect(cellsJSON(net.B, 0, id)).toEqual({ [`1.1/${C4 + 1}`]: "o96", [`1.145/${E4 + 1}`]: "o48", [`1.361/${E4 + 1}`]: "o" });
  });

  describe("правка в смузі, як у FL Studio", () => {
    it("нова нота — на своєму часі й клавіші, з тривалістю; читається назад", () => {
      const { net, id } = withLane("piano");
      change(net.A, () => putPianoNote(slotOf(net.A, 0, id), { time: 48, row: C4, value: noteValue(24) }, "4/4"));
      expect(cellsJSON(net.B, 0, id)).toEqual({ [`1.49/${C4 + 1}`]: "o24" });
      expect(pianoNote(slotOf(net.B, 0, id), `1.49/${C4 + 1}`, "4/4")).toEqual({ time: 48, row: C4, value: "o24" });
    });

    it("розтягнута нота — той самий ключ, нова тривалість", () => {
      const { net, id } = withLane("piano");
      change(net.A, () => putPianoNote(slotOf(net.A, 0, id), { time: 48, row: C4, value: "o" }, "4/4"));
      change(net.A, () => putPianoNote(slotOf(net.A, 0, id), { time: 48, row: C4, value: noteValue(96) }, "4/4"));
      expect(cellsJSON(net.B, 0, id)).toEqual({ [`1.49/${C4 + 1}`]: "o96" });
    });

    it("перенесена нота — в часі, по висоті й у сусідній рядок, з тією самою тривалістю", () => {
      const { net, id } = withLane("piano");
      change(net.A, () => putPianoNote(slotOf(net.A, 0, id), { time: 0, row: C4, value: "o72" }, "4/4"));
      change(net.A, () => movePianoNote(slotOf(net.A, 0, id), `1.1/${C4 + 1}`, slotOf(net.A, 0, id), 384 + 24, E4, "4/4"));
      expect(cellsJSON(net.B, 0, id)).toEqual({ [`2.25/${E4 + 1}`]: "o72" });
      change(net.A, () => movePianoNote(slotOf(net.A, 0, id), `2.25/${E4 + 1}`, slotOf(net.A, 1, id), 96, C4, "4/4"));
      expect([cellsJSON(net.B, 0, id), cellsJSON(net.B, 1, id)]).toEqual([{}, { [`1.97/${C4 + 1}`]: "o72" }]);
    });

    it("комірка тіку — обернене до її проміжку, і в 6/8 на тріолях", () => {
      for (const [ts, zoom] of [["4/4", 16], ["6/8", 24], ["3/4", 32]] as const) {
        const s = sc("piano", zoom, ts);
        [0, 1, s.cells - 1, s.cells, s.cells + 3].forEach((i) => expect(cellAt(s, cellSpan(s, i)[0])).toBe(i));
      }
      expect(cellAt(sc("piano"), 36)).toBe(1.5); // між долями — дробова
    });
  });
});
