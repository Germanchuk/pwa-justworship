import { describe, expect, it } from "vitest";
import { Editor, Transforms } from "slate";
import * as Y from "yjs";
import {
  canDivide,
  deleteRange,
  divideWords,
  insertText,
  layout,
  markLine,
  mergeLine,
  redo,
  songOf,
  splitLine,
  sungLines,
  textLines,
  toggleBorder,
  undo,
  undoable,
  type Song,
  type SungLine,
  type Syllable,
} from "../model";
import { syllableText } from "../model/syllables";
import { change, makePair } from "./harness";
import { setup, WORDS } from "./testKit";

const textOf = (l: SungLine, s: Syllable) => syllableText(l.words, s.from, s.to);

/** Пісня з одного рядка слів; `show` — склади з номерами по порядку появи: «Не1 бе2 | мо3». */
function sheet(words: string) {
  const net = makePair([{ words }]);
  const names = new Map<string, number>();
  const show = (song: Song = net.A) =>
    sungLines(song)
      .map((l) => l.list.map((w) => w.syllables.map((s) => `${textOf(l, s)}${names.get(s.key) ?? (names.set(s.key, names.size + 1), names.size)}`).join(" ")).join(" | "))
      .join(" ¶ ");
  /** Торкнутися між літерами: місце — за текстом рядка. */
  const cut = (at: number, song = net.A) => undoable(song, () => void toggleBorder(song, 0, at));
  const texts = (song: Song = net.A) => textLines(song).map((l) => l.text);
  /** Той самий документ після перезавантаження. */
  const reload = (song: Song) => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(song.doc));
    return songOf(doc);
  };
  return { ...net, show, cut, texts, reload };
}

describe("поділ слова (SONG-181, SONG-191)", () => {
  it("слово — один склад, поки не поділили; текст пісні не змінюється ніколи", () => {
    const s = sheet("Небеса моря");
    expect(s.show()).toBe("Небеса1 | моря2");
    s.cut(2);
    s.cut(4);
    expect(s.show()).toBe("Не1 бе3 са4 | моря2");
    expect(s.show(s.B)).toBe(s.show());
    expect(s.show(s.reload(s.B))).toBe(s.show());
    expect(s.texts()).toEqual(["Небеса моря"]);
    undo(s.A);
    expect(s.show()).toBe("Не1 беса3 | моря2");
  });

  it("об'єднали — номер першого; поділили знову — номер другого повернувся", () => {
    const s = sheet("Небеса");
    s.cut(2);
    expect(s.show()).toBe("Не1 беса2");
    s.cut(2);
    expect(s.show()).toBe("Небеса1");
    s.cut(3);
    expect(s.show()).toBe("Неб1 еса2");
  });

  it("межу перенесли через приголосну, хоч би що зробили першим, — номери на своїх голосних", () => {
    const s = sheet("Небеса");
    s.cut(2);
    expect(s.show()).toBe("Не1 беса2");
    s.cut(3);
    expect(s.show()).toBe("Не1 б3 еса2");
    s.cut(2);
    expect(s.show()).toBe("Неб1 еса2");
    s.cut(2);
    s.cut(3);
    expect(s.show()).toBe("Не1 беса2");
  });

  it("двоє, що позначили чи поділили одночасно, дають ті самі номери", () => {
    const s = sheet("Небеса");
    s.unlink();
    s.cut(2);
    s.cut(2, s.B);
    s.link();
    expect(s.show()).toBe("Не1 беса2");
    expect(s.show(s.B)).toBe(s.show());
  });

  it("слово без голосної — з наступним, у кінці рядка — з попереднім", () => {
    const steps = (words: string) => {
      const [l] = sungLines(sheet(words).A);
      return l.steps.map((x) => l.words.slice(x.from, x.to));
    };
    expect(steps("з темряви й світла")).toEqual(["з темряви", "й світла"]);
    expect(steps("прийшов в")).toEqual(["прийшов в"]);
    expect(steps("в")).toEqual([]);
  });
});

describe("правка тексту зі складами (SONG-187)", () => {
  /** «Не|бе|са моря», усе позначено. */
  const divided = () => {
    const s = sheet("Небеса моря");
    s.cut(2);
    s.cut(4);
    change(s.A, () => markLine(s.A, 0));
    expect(s.show()).toBe("Не1 бе2 са3 | моря4");
    return s;
  };
  const type = (s: ReturnType<typeof sheet>, offset: number, text: string) => change(s.A, () => void insertText(s.A, { line: 0, offset }, text));

  it("дописане в складі чи скраю слова входить у нього", () => {
    const s = divided();
    type(s, 3, "л");
    type(s, 7, "м");
    type(s, 0, "О");
    expect(s.show()).toBe("ОНе1 бле2 сам3 | моря4");
  });

  it("нове слово поруч — свій склад, без чужого номера, навіть коли старе стерли", () => {
    const s = divided();
    type(s, 6, " ");
    type(s, 7, "та");
    expect(s.show()).toBe("Не1 бе2 са3 | та5 | моря4");
    const paste = sheet("Небо");
    paste.cut(2);
    expect(paste.show()).toBe("Не1 бо2");
    change(paste.A, () => void insertText(paste.A, { line: 0, offset: 4 }, " твоє"));
    change(paste.A, () => void deleteRange(paste.A, { line: 0, offset: 0 }, { line: 0, offset: 5 }));
    expect(paste.show()).toBe("твоє3");
  });

  it("пробіл чи Enter посеред складу — номер у половини з голосною; склеїли — як було", () => {
    const s = divided();
    type(s, 3, " ");
    expect(s.show()).toBe("Не1 б5 | е2 са3 | моря4");
    change(s.A, () => void deleteRange(s.A, { line: 0, offset: 3 }, { line: 0, offset: 4 }));
    expect(s.show()).toBe("Не1 бе2 са3 | моря4");
    change(s.A, () => void splitLine(s.A, { line: 0, offset: 5 }));
    expect(s.show()).toBe("Не1 бе2 с6 ¶ а3 | моря4");
    change(s.A, () => void mergeLine(s.A, 1));
    expect(s.show()).toBe("Не1 бе2 са3 | моря4");
  });

  it("Enter у кінці слова й новий рядок — слово там своє", () => {
    const s = sheet("Небо");
    s.cut(2);
    change(s.A, () => {
      splitLine(s.A, { line: 0, offset: 4 });
      insertText(s.A, { line: 1, offset: 0 }, "Боже");
    });
    expect(s.show()).toBe("Не1 бо2 ¶ Боже3");
    change(s.A, () => void deleteRange(s.A, { line: 0, offset: 0 }, { line: 0, offset: 4 }));
    expect(s.show()).toBe(" ¶ Боже3");
  });

  it("стертий склад скасування повертає з тим самим номером — і в учасника після перезавантаження", () => {
    const s = divided();
    undoable(s.A, () => s.A.text.delete(layout(s.A)[0].at + 3, 2));
    expect(s.show()).toBe("Не1 са3 | моря4");
    undo(s.A);
    expect(s.show()).toBe("Не1 бе2 са3 | моря4");
    expect(s.show(s.reload(s.B))).toBe(s.show());
    redo(s.A);
    expect(s.show(s.B)).toBe("Не1 са3 | моря4");
    undoable(s.A, () => s.A.text.delete(layout(s.A)[0].at + 1, 9));
    undo(s.A);
    undo(s.A);
    expect(s.show(s.reload(s.B))).toBe("Не1 бе2 са3 | моря4");
  });

  it("друк в Аркуші — ті самі правила, видиме дерево — лише текст", () => {
    const { net, A } = setup([{ words: "Небо" }], WORDS, WORDS);
    undoable(net.A, () => void toggleBorder(net.A, 0, 2));
    const parts = () => sungLines(net.A)[0].list.map((w) => w.syllables.map((x) => sungLines(net.A)[0].words.slice(x.from, x.to)));
    expect(A.view.children).toEqual([{ type: "line", children: [{ text: "Небо" }] }]);
    Transforms.select(A.view, { path: [0, 0], offset: 4 });
    for (const char of "м та") Editor.insertText(A.view, char);
    expect(parts()).toEqual([["Не", "бом"], ["та"]]);
    expect(Editor.string(A.view, [0])).toBe("Небом та");
  });
});

describe("«Поділити на склади» (SONG-190)", () => {
  it("ділить усю пісню за один крок скасування; тексту, акордів і структурних приміток не чіпає", () => {
    const net = makePair([{ words: "/Приспів" }, { chords: "| Am | F |", words: "Небеса  Ім___ʼя" }, { words: "Слава Богу" }]);
    const texts = () => textLines(net.A).map((l) => l.text);
    const parts = () => sungLines(net.B).map((l) => l.steps.map((x) => textOf(l, x)).join(" "));
    const was = texts();
    expect(canDivide(net.A)).toBe(true);
    undoable(net.A, () => divideWords(net.A));
    expect(parts()).toEqual(["", "Не бе са Ім ʼя", "Сла ва Бо гу"]);
    expect(texts()).toEqual(was);
    expect(canDivide(net.A)).toBe(false);
    undo(net.A);
    expect(parts()).toEqual(["", "Небеса Імʼя", "Слава Богу"]);
  });

  it("поділеного руками й лишеного цілим не чіпає, а слово, що лише має ноту, ділить", () => {
    const s = sheet("Небеса моря земля");
    s.cut(4);
    s.cut(9);
    s.cut(9); // людина об'єднала «моря»
    undoable(s.A, () => markLine(s.A, 0));
    expect(canDivide(s.A)).toBe(true);
    undoable(s.A, () => divideWords(s.A));
    expect(s.show()).toBe("Небе1 са2 | моря3 | зем4 ля5");
    expect(canDivide(s.A)).toBe(false);
    s.cut(9);
    expect(s.show()).toBe("Небе1 са2 | мо3 ря6 | зем4 ля5");
  });
});
