import { describe, expect, it } from "vitest";
import { Editor, Transforms } from "slate";
import { canDivide, cutsOf, divideWords, dropPads, hiddenCuts, replaceIn, songBars, textLines, undo, undoable, without } from "../model";
import { createLaneView, type LaneDisplay } from "../bridge/laneView";
import { change, makePair } from "./harness";

const EDIT: LaneDisplay = { words: true, chords: true, cuts: true };
const READ: LaneDisplay = { words: true, chords: true };

/** Пробіл від кнопки в очікуваному тексті — `·`, щоб його було видно. */
const PAD = "\u00a0";
const p = (text: string) => text.replace(/·/g, PAD);

const setup = (chords: string, words: string) => {
  const net = makePair([{ chords, words }]);
  const [A, B] = [createLaneView(net.A, EDIT), createLaneView(net.B, READ)];
  const texts = (song = net.A) => textLines(song).map((l) => l.text);
  const at = (offset: number) => Transforms.select(A.view, { path: [1, 0], offset });
  const select = (from: number, to: number) => Transforms.select(A.view, { anchor: { path: [1, 0], offset: from }, focus: { path: [1, 0], offset: to } });
  const type = (offset: number, text = "_") => (at(offset), Editor.insertText(A.view, text));
  const seen = () => Array.from(A.view.children, (_, i) => Editor.string(A.view, [i]));
  const read = () => texts().map((t, i) => without(t, hiddenCuts(net.A)[i]));
  return { net, A, B, texts, at, select, type, seen, read };
};

describe("`_` у словах (SONG-189)", () => {
  it("ділить слово один `_` між літерами; кілька поспіль чи з краю слова — розтягують", () => {
    expect(cutsOf("Не_бе_са")).toEqual([2, 5]);
    expect(cutsOf("Ім_ʼя")).toEqual([2]);
    expect(cutsOf("Ім___ʼя душа_ _")).toEqual([]);
  });

  it("руками — акордів не чіпає ніколи: рядок акордів той самий, у читанні й в учасника все стоїть, як набрано", () => {
    const { net, A, texts, at, type, select, seen, read } = setup("| Am . . . | F . . . |", "Небеса  говорять");
    const chords = texts()[0];
    type(2);
    expect(A.view.selection?.anchor).toEqual({ path: [1, 0], offset: 3 });
    type(5);
    expect(texts()).toEqual([chords, "Не_бе_са  говорять"]);
    expect(seen()).toEqual(texts());
    expect(texts(net.B)).toEqual(texts());
    expect(read()).toEqual(texts());
    Editor.deleteBackward(A.view);
    at(2);
    Editor.deleteForward(A.view);
    expect(texts()).toEqual([chords, "Небеса  говорять"]);
    select(0, 6);
    Editor.insertText(A.view, "Зем_ля");
    expect(texts()).toEqual([chords, "Зем_ля  говорять"]);
  });

  it("розтягують кілька `_` — так само: акорди стоять, у читанні видно все", () => {
    const { texts, type, read } = setup("D/F#|G  Am  G", "Одне понад усе");
    [2, 3, 4].forEach((col) => type(col));
    expect(texts()).toEqual(["D/F#|G  Am  G", "Од___не понад усе"]);
    expect(read()).toEqual(texts());
  });

  it("праворуч акордів немає — поділ нічого не зсуває, у читанні його сховано", () => {
    const { texts, type, read } = setup("Am  F", "Небеса святі, Господь");
    type(2);
    type(17);
    expect(texts()).toEqual(["Am  F", "Не_беса святі, Го_сподь"]);
    expect(read()).toEqual(["Am  F", "Не_беса святі, Господь"]);
  });

  it("слова без акордів над ними — лише `_`", () => {
    const net = makePair([{ words: "Небеса" }]);
    const A = createLaneView(net.A, EDIT);
    Transforms.select(A.view, { path: [0, 0], offset: 2 });
    Editor.insertText(A.view, "_");
    expect(textLines(net.A).map((l) => l.text)).toEqual(["Не_беса"]);
  });
});

describe("«Поділити на склади» (SONG-190)", () => {
  it("ділить усю пісню, акорди — за словами, читання й час ті самі; один крок скасування", () => {
    const net = makePair([{ words: "/Приспів" }, { chords: "| Am . . . | F . . . |", words: "Небеса  говорять" }, { words: "Слава Богу" }, { chords: "D/F#|G  Am", words: "Од_не понад усе" }]);
    const A = createLaneView(net.A, EDIT);
    const texts = () => textLines(net.A).map((l) => l.text);
    const read = () => texts().map((t, i) => without(t, hiddenCuts(net.A)[i]));
    const time = () => JSON.stringify(songBars(net.A, "4/4").map((b) => b.blocks.map(({ name, from, to }) => [name, from, to])));
    const [was, seenWas, timeWas] = [texts(), read(), time()];
    expect(canDivide(net.A)).toBe(true);
    undoable(net.A, () => divideWords(net.A));
    expect(texts()).toEqual([
      "/Приспів",
      p("| ·Am· . . .· |· F . . . |"),
      "Не_бе_са  го_во_рять",
      "Сла_ва Бо_гу",
      p("D/F#|G  ·Am"),
      "Од_не по_над у_се",
    ]);
    expect(read()).toEqual(seenWas);
    expect(time()).toBe(timeWas);
    expect(canDivide(net.A)).toBe(false);
    expect(Array.from(A.view.children, (_, i) => Editor.string(A.view, [i]))).toEqual(texts());
    undo(net.A);
    expect(texts()).toEqual(was);
  });

  const divided = (chords: string, words: string) => {
    const at = setup(chords, words);
    undoable(at.net.A, () => divideWords(at.net.A));
    return at;
  };

  it("довгий акорд лишається цілим — пробіл за ним; табуляція — так само", () => {
    const long = divided("F#m7/C# G", "Небеса святі, Господь");
    expect(long.texts()).toEqual([p("F#m7/C#·· G"), "Не_бе_са свя_ті, Гос_подь"]);
    expect(long.read()).toEqual(["F#m7/C# G", "Небеса святі, Господь"]);
    const tab = divided("D\t\tC", "Небо");
    expect(tab.texts()).toEqual([p("D\t·\tC"), "Не_бо"]);
    expect(tab.read()).toEqual(["D\t\tC", "Небо"]);
  });

  it("прибрали `_` кнопки чи слово з ним — її пробіл теж зник, одним кроком скасування", () => {
    const { net, A, texts, at, select, seen, read } = divided("| Am . . . | F . . . |", "Небеса  говорять");
    const all = texts();
    at(3);
    Editor.deleteBackward(A.view);
    expect(texts()).toEqual([p("| Am· . . .· |· F . . . |"), "Небе_са  го_во_рять"]);
    expect(read()).toEqual(["| Am . . . | F . . . |", "Небеса  говорять"]);
    undo(net.A);
    expect(texts()).toEqual(all);
    select(0, 8);
    Editor.insertText(A.view, "О");
    expect(texts()).toEqual([p("| Am . . .· |· F . . . |"), "О  го_во_рять"]);
    select(0, texts()[1].length);
    Editor.deleteFragment(A.view);
    expect(texts()).toEqual(["| Am . . . | F . . . |", ""]);
    expect(seen()).toEqual(texts());
  });

  it("`_` руками поруч із поділеним: видно лише його, поділ кнопки сховано й далі", () => {
    const { texts, type, read, at, A } = divided("| Am . . . | F . . . |", "Небеса  говорять");
    const chords = texts()[0];
    type(0, "О, ");
    expect([texts()[0], read()]).toEqual([chords, ["| Am . . . | F . . . |", "О, Небеса  говорять"]]);
    at(texts()[1].indexOf("рять") + 2);
    Editor.insertText(A.view, "_");
    expect([texts()[0], read()]).toEqual([chords, ["| Am . . . | F . . . |", "О, Небеса  говоря_ть"]]);
  });

  it("межу пересунули однією правкою — пара лишилась; стерли й поставили наново — це вже руками", () => {
    const { net, texts, read } = divided("Am    F", "Нести");
    const write = (text: string) =>
      change(net.A, () => {
        const was = texts()[1];
        replaceIn(net.A, 1, text);
        dropPads(net.A, 1, was);
      });
    expect(texts()[1]).toBe("Нес_ти");
    write("Не_сти");
    expect(read()).toEqual(["Am    F", "Нести"]);
    write("Нести");
    write("Не_сти");
    expect(texts()).toEqual(["Am    F", "Не_сти"]);
    expect(read()).toEqual(texts());
  });

  it("звичайний пробіл між акордами стерли — акорди однаково не злипаються", () => {
    const { net, texts, read } = divided("Am F", "Ніхто");
    expect(texts()).toEqual([p("Am ·F"), "Ніх_то"]);
    change(net.A, () => replaceIn(net.A, 0, p("Am·F")));
    expect(read()).toEqual([p("Am·F"), "Ніх_то"]);
    change(net.A, () => {
      replaceIn(net.A, 1, "Ніхто");
      dropPads(net.A, 1, "Ніх_то");
    });
    expect(texts()).toEqual(["Am F", "Ніхто"]);
  });

  it("копія — як на екрані: у читанні без поділу, у правці з ним", () => {
    const { A, B } = divided("Am   F", "Небеса");
    [A, B].forEach((v) => Transforms.select(v.view, Editor.range(v.view, [])));
    expect(A.copyText()).toBe(p("Am·  · F\nНе_бе_са"));
    expect(B.copyText()).toBe("Am   F\nНебеса");
    Transforms.select(B.view, { anchor: { path: [1, 0], offset: 4 }, focus: { path: [1, 0], offset: 8 } });
    expect(B.copyText()).toBe("еса");
  });
});
