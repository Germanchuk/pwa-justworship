import { describe, expect, it } from "vitest";
import { Editor, Transforms } from "slate";
import { canDivide, cutsOf, divideWords, followPads, hiddenCuts, replaceIn, songBars, textLines, undo, undoable, without } from "../model";
import { createLaneView, type LaneDisplay } from "../bridge/laneView";
import { change, makePair } from "./harness";

const EDIT: LaneDisplay = { words: true, chords: true, cuts: true };
const READ: LaneDisplay = { words: true, chords: true };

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

  it("поставили — буквально над ним пробіл в акордах, прибрали — зник; час той самий; в учасника те саме", () => {
    const { net, A, texts, at, type, seen, read } = setup("| Am . . . | F . . . |", "Небеса  говорять");
    const time = () => songBars(net.A, "4/4")[0].blocks.map(({ name, from, to }) => [name, from, to]);
    const before = time();
    type(2);
    expect(texts()).toEqual(["|  Am . . . | F . . . |", "Не_беса  говорять"]);
    expect(A.view.selection?.anchor).toEqual({ path: [1, 0], offset: 3 });
    type(5);
    expect(texts()).toEqual(["|  Am  . . . | F . . . |", "Не_бе_са  говорять"]);
    expect(seen()).toEqual(texts());
    expect(texts(net.B)).toEqual(texts());
    expect(time()).toEqual(before);
    // У читанні — рівно те, що було до поділу.
    expect(read()).toEqual(["| Am . . . | F . . . |", "Небеса  говорять"]);

    Editor.deleteBackward(A.view);
    expect(texts()).toEqual(["|  Am . . . | F . . . |", "Не_беса  говорять"]);
    at(2);
    Editor.deleteForward(A.view);
    expect(texts()).toEqual(["| Am . . . | F . . . |", "Небеса  говорять"]);
  });

  it("розтягують кілька `_` — над кожним пробіл, і в читанні видно все", () => {
    const { texts, type, read } = setup("D/F#|G  Am  G", "Одне понад усе");
    [2, 3, 4].forEach((col) => type(col));
    expect(texts()).toEqual(["D/F#   |G  Am  G", "Од___не понад усе"]);
    expect(read()).toEqual(texts());
  });

  it("`_` і пробіл — один крок скасування", () => {
    const { net, texts, type, seen } = setup("Am   F", "Небеса");
    type(4);
    expect(texts()).toEqual(["Am    F", "Небе_са"]);
    undo(net.A);
    expect(texts()).toEqual(["Am   F", "Небеса"]);
    expect(seen()).toEqual(texts());
  });

  it("посеред акорду — пробіл за ним, акорд цілий; праворуч акордів немає — рядок акордів як був", () => {
    const { texts, type, read } = setup("F#m7/C# G", "Небеса святі, Господь");
    type(2);
    expect(texts()[0]).toBe("F#m7/C#  G");
    type(5);
    expect(texts()[0]).toBe("F#m7/C#   G");
    type(18);
    expect(texts()).toEqual(["F#m7/C#   G", "Не_бе_са святі, Го_сподь"]);
    expect(read()).toEqual(["F#m7/C# G", "Небеса святі, Господь"]);
  });

  it("слово стерли чи замінили разом із `_` — його пробілів в акордах теж немає, скасування повертає все", () => {
    const { net, A, texts, type, select, seen } = setup("| Am . . . | F . . . |", "Небеса  говорять");
    type(2);
    type(5);
    const divided = texts();
    select(0, 8);
    Editor.deleteFragment(A.view);
    expect(texts()).toEqual(["| Am . . . | F . . . |", "  говорять"]);
    undo(net.A);
    expect(texts()).toEqual(divided);
    select(0, 8);
    Editor.insertText(A.view, "О");
    expect(texts()).toEqual(["| Am . . . | F . . . |", "О  говорять"]);
    select(0, texts()[1].length);
    Editor.deleteFragment(A.view);
    expect(texts()).toEqual(["| Am . . . | F . . . |", ""]);
    expect(seen()).toEqual(texts());
  });

  it("кілька `_` однією правкою (поле смуги, вставка) — пробіл над кожним; прибрали всі — як було", () => {
    const { net, texts } = setup("| Am . . . | F . . . |", "Небеса говорять");
    const write = (text: string) =>
      change(net.A, () => {
        const was = texts()[1];
        replaceIn(net.A, 1, text);
        followPads(net.A, 1, was);
      });
    write("Не_бе_са го_во_рять");
    expect(texts()[0].length).toBe("| Am . . . | F . . . |".length + 4);
    write("Небеса говорять");
    expect(texts()[0]).toBe("| Am . . . | F . . . |");
    write("Небеса го_ворили");
    expect(texts()[0].length).toBe("| Am . . . | F . . . |".length + 1);
    write("Земля");
    expect(texts()[0]).toBe("| Am . . . | F . . . |");
  });

  it("останнього пробілу між акордами не забирає — вони не злипаються", () => {
    const { net, read } = setup("Am F", "Небе_са");
    expect(read()).toEqual(["Am F", "Небеса"]);
    change(net.A, () => {
      replaceIn(net.A, 1, "Не_беса");
      followPads(net.A, 1, "Небеса");
      replaceIn(net.A, 1, "Небеса");
      followPads(net.A, 1, "Не_беса");
      replaceIn(net.A, 0, "Am F");
    });
    expect(read()).toEqual(["Am F", "Небеса"]);
  });

  it("акорди, розставлені табуляцією, — так само", () => {
    const { texts, type, read, A } = setup("D\t\tC", "Небеса");
    type(1);
    expect(texts()[0]).toBe("D \t\tC");
    expect(read()[0]).toBe("D\t\tC");
    Editor.deleteBackward(A.view);
    expect(texts()).toEqual(["D\t\tC", "Небеса"]);
  });

  it("слова без акордів над ними — лише `_`", () => {
    const net = makePair([{ words: "Небеса" }]);
    const A = createLaneView(net.A, EDIT);
    Transforms.select(A.view, { path: [0, 0], offset: 2 });
    Editor.insertText(A.view, "_");
    expect(textLines(net.A).map((l) => l.text)).toEqual(["Не_беса"]);
  });

  it("копія — як на екрані: у читанні без поділу, у правці з ним", () => {
    const { A, B, type } = setup("Am   F", "Небеса");
    type(4);
    [A, B].forEach((v) => Transforms.select(v.view, Editor.range(v.view, [])));
    expect(A.copyText()).toBe("Am    F\nНебе_са");
    expect(B.copyText()).toBe("Am   F\nНебеса");
    Transforms.select(B.view, { anchor: { path: [1, 0], offset: 3 }, focus: { path: [1, 0], offset: 7 } });
    expect(B.copyText()).toBe("еса");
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
      "|  Am  . . .  |  F . . . |",
      "Не_бе_са  го_во_рять",
      "Сла_ва Бо_гу",
      "D/F#|G   Am",
      "Од_не по_над у_се",
    ]);
    expect(read()).toEqual(seenWas);
    expect(time()).toBe(timeWas);
    expect(canDivide(net.A)).toBe(false);
    expect(Array.from(A.view.children, (_, i) => Editor.string(A.view, [i]))).toEqual(texts());
    undo(net.A);
    expect(texts()).toEqual(was);
  });
});
