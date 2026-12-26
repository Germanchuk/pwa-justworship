import { describe, expect, it } from "vitest";
import { Editor, Transforms } from "slate";
import * as Y from "yjs";
import {
  deleteRange,
  insertText,
  layout,
  markLine,
  mergeLine,
  redo,
  replaceIn,
  songOf,
  splitLine,
  sungLines,
  textLines,
  toggleBorder,
  turnAt,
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

describe("поділ слова (SONG-181, SONG-190, SONG-191)", () => {
  it("слова поділені самі; поділ правлять, а текст пісні не змінюється ніколи", () => {
    const s = sheet("Небеса моря");
    expect(s.show()).toBe("Не1 бе2 са3 | мо4 ря5");
    s.cut(4);
    s.cut(9);
    expect(s.show()).toBe("Не1 беса2 | моря4");
    expect(s.show(s.B)).toBe(s.show());
    expect(s.show(s.reload(s.B))).toBe(s.show());
    expect(s.texts()).toEqual(["Небеса моря"]);
    undo(s.A);
    expect(s.show()).toBe("Не1 беса2 | мо4 ря5");
  });

  it("прочитати поділ — не правка: документ не міняється, дописане слово ділиться одразу", () => {
    const s = sheet("Небеса");
    const before = Y.encodeStateAsUpdate(s.A.doc);
    expect(s.show()).toBe("Не1 бе2 са3");
    expect(Y.encodeStateAsUpdate(s.A.doc)).toEqual(before);
    change(s.B, () => void insertText(s.B, { line: 0, offset: 6 }, " моря"));
    expect(s.show()).toBe("Не1 бе2 са3 | мо4 ря5");
    expect(s.show(s.B)).toBe(s.show());
  });

  it("об'єднали — номер першого; поділили знову — номер другого повернувся", () => {
    const s = sheet("Небеса");
    s.cut(4);
    expect(s.show()).toBe("Не1 беса2");
    s.cut(2);
    expect(s.show()).toBe("Небеса1");
    s.cut(3);
    expect(s.show()).toBe("Неб1 еса2");
  });

  it("межу перенесли через приголосну, хоч би що зробили першим, — номери на своїх голосних", () => {
    const s = sheet("Небеса");
    s.cut(4);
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
    s.cut(4);
    s.cut(4, s.B);
    s.link();
    expect(s.show()).toBe("Не1 беса2");
    expect(s.show(s.B)).toBe(s.show());
  });

  it("слово без голосної — з наступним, у кінці рядка — з попереднім", () => {
    const steps = (words: string) => {
      const [l] = sungLines(sheet(words).A);
      return l.steps.map((x) => l.words.slice(x.from, x.to));
    };
    expect(steps("з темряви й світла")).toEqual(["з тем", "ря", "ви", "й світ", "ла"]);
    expect(steps("прийшов в")).toEqual(["прий", "шов в"]);
    expect(steps("в")).toEqual([]);
  });
});

describe("правка тексту зі складами (SONG-187)", () => {
  /** «Не|бе|са моря», усе позначено. */
  const divided = () => {
    const s = sheet("Небеса моря");
    s.cut(9);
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
    change(paste.A, () => markLine(paste.A, 0));
    expect(paste.show()).toBe("Не1 бо2");
    change(paste.A, () => void insertText(paste.A, { line: 0, offset: 4 }, " твоє"));
    change(paste.A, () => void deleteRange(paste.A, { line: 0, offset: 0 }, { line: 0, offset: 5 }));
    expect(paste.show()).toBe("тво3 є4");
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
    change(s.A, () => markLine(s.A, 0));
    change(s.A, () => {
      splitLine(s.A, { line: 0, offset: 4 });
      insertText(s.A, { line: 1, offset: 0 }, "Боже");
    });
    expect(s.show()).toBe("Не1 бо2 ¶ Бо3 же4");
    change(s.A, () => void deleteRange(s.A, { line: 0, offset: 0 }, { line: 0, offset: 4 }));
    expect(s.show()).toBe(" ¶ Бо3 же4");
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
    undoable(net.A, () => markLine(net.A, 0));
    const parts = () => sungLines(net.A)[0].list.map((w) => w.syllables.map((x) => sungLines(net.A)[0].words.slice(x.from, x.to)));
    expect(A.view.children).toEqual([{ type: "line", children: [{ text: "Небо" }] }]);
    Transforms.select(A.view, { path: [0, 0], offset: 4 });
    for (const char of "м та") Editor.insertText(A.view, char);
    expect(parts()).toEqual([["Не", "бом"], ["та"]]);
    expect(Editor.string(A.view, [0])).toBe("Небом та");
  });
});

describe("акорд посеред слова (SONG-194)", () => {
  /** Склади рядка через `|` і рядок акордів, який можна переписати. */
  const over = (chords: string, words: string) => {
    const net = makePair([{ chords, words }]);
    const parts = (song: Song = net.A) => sungLines(song)[0].list.map((w) => w.syllables.map((s) => textOf(sungLines(song)[0], s)).join("|")).join(" ");
    const chord = (text: string) => undoable(net.A, () => replaceIn(net.A, 0, text));
    return { ...net, parts, chord };
  };

  it("межа — між літерою перед акордом і літерою під його першим символом", () => {
    expect(over("|Gm  F|", " Є І_м'я").parts()).toBe("Є І|м'я");
    expect(over("|Gm  G|", "Осанна").parts()).toBe("О|санн|а");
    // Голосної з одного боку немає — ділить так само.
    expect(over("|C G|", "Спас").parts()).toBe("Спа|с");
    expect(over("|C  D |", "Христос").parts()).toBe("Хрис|тос");
    // Кілька акордів в одному слові — кожен під собою.
    expect(over("|C D E |", "Небеса").parts()).toBe("Неб|ес|а");
  });

  it("перший акорд рядка, акорди без тактів і крапки не ділять", () => {
    expect(over("  |C . . |", "Небеса").parts()).toBe("Не|бе|са");
    expect(over("C  G", "Небеса").parts()).toBe("Не|бе|са");
  });

  it("акорд пересунули — межа за ним; пішов — слово ділиться, як до нього", () => {
    const s = over("|C  G |", "Небеса");
    change(s.A, () => markLine(s.A, 0));
    const keys = () => sungLines(s.A)[0].steps.map((x) => x.key);
    const before = keys();
    expect(s.parts()).toBe("Не|бе|са");
    s.chord("|C G |");
    expect(s.parts()).toBe("Неб|е|са");
    expect(keys()).toEqual(before);
    s.chord("|C        G |");
    expect(s.parts()).toBe("Не|бе|са");
    expect(s.parts(s.B)).toBe(s.parts());
  });

  it("слово об'єднали руками — акорд його однаково ділить, а поставленої ним межі руками не прибрати", () => {
    const s = over("|C  G |", "Небеса");
    undoable(s.A, () => void toggleBorder(s.A, 0, 2));
    expect(s.parts()).toBe("Небе|са");
    const [word] = sungLines(s.A)[0].list;
    expect(turnAt(word, 4)).toEqual({ at: 4, name: "G" });
    expect(turnAt(word, 2)).toBeUndefined();
    undoable(s.A, () => void toggleBorder(s.A, 0, 4));
    expect(s.parts()).toBe("Небе|са");
  });
});
