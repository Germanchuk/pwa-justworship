import { describe, expect, it } from "vitest";
import { Editor, Transforms } from "slate";
import { cutsOf, followCuts, hiddenCuts, replaceIn, songBars, textLines, undo, without } from "../model";
import { createLaneView, type LaneDisplay } from "../bridge/laneView";
import { change, makePair } from "./harness";

const EDIT: LaneDisplay = { words: true, chords: true, cuts: true };
const READ: LaneDisplay = { words: true, chords: true };

const setup = (chords: string, words: string) => {
  const net = makePair([{ chords, words }]);
  const [A, B] = [createLaneView(net.A, EDIT), createLaneView(net.B, READ)];
  const texts = (song = net.A) => textLines(song).map((l) => l.text);
  const at = (offset: number) => Transforms.select(A.view, { path: [1, 0], offset });
  const seen = () => Array.from(A.view.children, (n) => Editor.string(A.view, [A.view.children.indexOf(n)]));
  const read = () => texts().map((t, i) => without(t, hiddenCuts(net.A)[i]));
  return { net, A, B, texts, at, seen, read };
};

describe("знак складу (SONG-189)", () => {
  it("знак — лише одразу за літерою", () => {
    expect(cutsOf("Не·бе•са")).toEqual([2, 5]);
    expect(cutsOf("• Вступ · тихо")).toEqual([]);
    expect(cutsOf("Ім__·ʼя")).toEqual([4]);
  });

  it("поставили — над ним в акордах пробіл, прибрали — зник; час той самий; в учасника те саме", () => {
    const { net, A, texts, at, seen, read } = setup("| Am . . . | F . . . |", "Небеса  говорять");
    const time = () => songBars(net.A, "4/4")[0].blocks.map(({ name, from, to }) => [name, from, to]);
    const before = time();
    at(2);
    Editor.insertText(A.view, "·");
    expect(texts()).toEqual(["|  Am . . . | F . . . |", "Не·беса  говорять"]);
    expect(A.view.selection?.anchor).toEqual({ path: [1, 0], offset: 3 });
    at(5);
    Editor.insertText(A.view, "•");
    expect(texts()).toEqual(["|  Am  . . . | F . . . |", "Не·бе•са  говорять"]);
    expect(seen()).toEqual(texts());
    expect(texts(net.B)).toEqual(texts());
    expect(time()).toEqual(before);
    // У читанні — рівно те, що було до знаків.
    expect(read()).toEqual(["| Am . . . | F . . . |", "Небеса  говорять"]);

    Editor.deleteBackward(A.view);
    expect(texts()).toEqual(["|  Am . . . | F . . . |", "Не·беса  говорять"]);
    at(2);
    Editor.deleteForward(A.view);
    expect(texts()).toEqual(["| Am . . . | F . . . |", "Небеса  говорять"]);
  });

  it("знак і пробіл — один крок скасування", () => {
    const { net, A, texts, at, seen } = setup("Am   F", "Небеса");
    at(4);
    Editor.insertText(A.view, "·");
    expect(texts()).toEqual(["Am    F", "Небе·са"]);
    undo(net.A);
    expect(texts()).toEqual(["Am   F", "Небеса"]);
    expect(seen()).toEqual(texts());
  });

  it("посеред акорду — пробіл за ним, акорд цілий; праворуч акордів немає — рядок акордів як був", () => {
    const { A, texts, at, read } = setup("F#m7/C# G", "Небеса святі, Господь");
    at(2);
    Editor.insertText(A.view, "·");
    expect(texts()[0]).toBe("F#m7/C#  G");
    at(5);
    Editor.insertText(A.view, "·");
    expect(texts()[0]).toBe("F#m7/C#   G");
    at(18);
    Editor.insertText(A.view, "·");
    expect(texts()).toEqual(["F#m7/C#   G", "Не·бе·са святі, Го·сподь"]);
    expect(read()).toEqual(["F#m7/C# G", "Небеса святі, Господь"]);
  });

  it("кілька знаків однією правкою (поле смуги) — пробіл над кожним; прибрали всі — як було", () => {
    const { net, texts } = setup("| Am . . . | F . . . |", "Небеса говорять");
    const write = (text: string) =>
      change(net.A, () => {
        const was = texts()[1];
        replaceIn(net.A, 1, text);
        followCuts(net.A, 1, was);
      });
    write("Не·бе·са го·во·рять");
    expect(texts()[0].length).toBe("| Am . . . | F . . . |".length + 4);
    write("Небеса говорять");
    expect(texts()[0]).toBe("| Am . . . | F . . . |");
    // Разом зі знаком змінили слова — акордів не чіпаємо.
    write("Небеса го·ворили");
    expect(texts()[0]).toBe("| Am . . . | F . . . |");
  });

  it("пробілу забрати нема — акорди в читанні не злипаються", () => {
    const { read } = setup("Am F", "Не·бе·са");
    expect(read()).toEqual(["Am F", "Небеса"]);
  });

  it("слова без акордів над ними — лише знак", () => {
    const net = makePair([{ words: "Небеса" }]);
    const A = createLaneView(net.A, EDIT);
    Transforms.select(A.view, { path: [0, 0], offset: 2 });
    Editor.insertText(A.view, "·");
    expect(textLines(net.A).map((l) => l.text)).toEqual(["Не·беса"]);
  });

  it("копія — як на екрані: у читанні без знаків, у правці з ними", () => {
    const { A, B, at } = setup("Am   F", "Небеса");
    at(4);
    Editor.insertText(A.view, "·");
    [A, B].forEach((v) => Transforms.select(v.view, Editor.range(v.view, [])));
    expect(A.copyText()).toBe("Am    F\nНебе·са");
    expect(B.copyText()).toBe("Am   F\nНебеса");
    Transforms.select(B.view, { anchor: { path: [1, 0], offset: 3 }, focus: { path: [1, 0], offset: 7 } });
    expect(B.copyText()).toBe("еса");
  });
});
