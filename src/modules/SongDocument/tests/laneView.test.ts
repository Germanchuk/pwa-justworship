/**
 * Мідлвер «видиме дерево ↔ модель пісні» (ADR-0007, ADR-0013): два учасники
 * на двох копіях моделі в Yjs, у кожного своє видиме дерево — рядки тексту,
 * які він вибрав бачити. `expect` фіксує те, ЩО Є.
 */
import { describe, expect, it } from "vitest";
import { Editor, Transforms } from "slate";
import { change } from "./harness";
import { colorAt, linesOf, paintLines, removeLine, replaceIn } from "../model";
import { LaneDisplay } from "../bridge/laneView";
import { selectedText } from "../bridge/clipboard";
import { ALL, at, CHORDS, deleteSelection, doc, NONE, setup as setupWith, shown, texts, WORDS } from "./testKit";

// Рядки тексту:
//   0 /Куплет · 1 Am F… · 2 Ти святий… · 3 F C… · 4 Твоє світло… · 5 (порожній) · 6 F G · 7 Алилуя
// Рядки пісні: 0 /Куплет · 1 Am F… + Ти святий… · 2 F C… + Твоє світло… · 3 порожній · 4 F G + Алилуя
const SONG = [
  { words: "/Куплет" },
  //       0123456789012345678
  { words: "Ти святий, Господь", chords: "Am F       C   G" },
  { words: "Твоє світло серед ночі", chords: "F    C      G     Am" },
  { words: "" },
  { words: "Алилуя", chords: "F G" },
];

const setup = (a: LaneDisplay, b: LaneDisplay) => setupWith(SONG, a, b);
const clipboard = (text: string) => ({ getData: (t: string) => (t === "text/plain" ? text : "") }) as DataTransfer;

describe("проєкція: кожен бачить свої рядки, каркас — завжди", () => {
  it("усе / лише слова / лише акорди / нічого", () => {
    const { net, A, B } = setup(WORDS, CHORDS);
    expect(texts(net.A)).toEqual(["n:/Куплет", "c:Am F       C   G", "w:Ти святий, Господь", "c:F    C      G     Am", "w:Твоє світло серед ночі", "e:", "c:F G", "w:Алилуя"]);
    expect(shown(A)).toEqual(["/Куплет", "Ти святий, Господь", "Твоє світло серед ночі", "", "Алилуя"]);
    expect(shown(B)).toEqual(["/Куплет", "Am F       C   G", "F    C      G     Am", "", "F G"]);
    A.setDisplay(NONE);
    expect(shown(A)).toEqual(["/Куплет", ""]);
    A.setDisplay(ALL);
    expect(shown(A).slice(1, 3)).toEqual(["Am F       C   G", "Ти святий, Господь"]);
  });
});

describe("вид рядка — з вмісту, рядки пісні перегруповуються самі", () => {
  it("дописав слово в рядок акордів — він став словами; акорди й слова вже не пара", () => {
    const { net, A } = setup(ALL, ALL);
    at(A, 1, 16);
    Editor.insertText(A.view, " ок");
    expect(texts(net.B)[1]).toBe("w:Am F       C   G ок");
    expect(doc(net.B).slice(1, 3)).toEqual([" / Am F       C   G ок", " / Ти святий, Господь"]);
  });

  it("слова над словами: верхній став акордами — вони злились в один рядок пісні", () => {
    const { net, A } = setupWith([{ words: "Перший" }, { words: "Другий" }], ALL, ALL);
    Transforms.select(A.view, { anchor: { path: [0, 0], offset: 0 }, focus: { path: [0, 0], offset: 6 } });
    Editor.insertText(A.view, "Am");
    expect(doc(net.B)).toEqual(["Am / Другий"]);
  });

  it("у порожньому рядку набрав акорди — рядок акордів; він стає парою зі словами під ним", () => {
    const { net, A } = setupWith([{ words: "" }, { words: "Слава" }], ALL, ALL);
    at(A, 0, 0);
    Editor.insertText(A.view, "Em");
    expect(texts(net.B)).toEqual(["c:Em", "w:Слава"]);
    expect(doc(net.B)).toEqual(["Em / Слава"]);
  });

  it("рядок самих акордів над порожнім — окремий рядок пісні без слів", () => {
    const { net } = setup(ALL, ALL);
    expect(doc(net.A)).toEqual([
      " / /Куплет",
      "Am F       C   G / Ти святий, Господь",
      "F    C      G     Am / Твоє світло серед ночі",
      " / ",
      "F G / Алилуя",
    ]);
  });
});

describe("Enter, Backspace, Delete — як у звичайному тексті", () => {
  it("Enter посеред слів — хвіст новим рядком; акорди лишаються над першою частиною", () => {
    const { net, A } = setup(ALL, ALL);
    at(A, 2, 11);
    Editor.insertBreak(A.view);
    expect(doc(net.B).slice(1, 3)).toEqual(["Am F       C   G / Ти святий, ", " / Господь"]);
    expect(A.view.selection?.anchor).toEqual({ path: [3, 0], offset: 0 });
  });

  it("Enter посеред акордів — два рядки акордів; другий — пара зі словами", () => {
    const { net, A } = setup(ALL, ALL);
    at(A, 1, 4);
    Editor.insertBreak(A.view);
    expect(texts(net.B).slice(1, 4)).toEqual(["c:Am F", "c:       C   G", "w:Ти святий, Господь"]);
    expect(doc(net.B).slice(1, 3)).toEqual(["Am F / ", "       C   G / Ти святий, Господь"]);
  });

  it("Enter на початку рядка — над ним порожній, а рядок пісні з динамікою їде вниз цілим", () => {
    const { net, A } = setup(ALL, ALL);
    change(net.A, () => paintLines(net.A, [linesOf(net.A)[1]], "loud", "Оля"));
    at(A, 2, 0);
    Editor.insertBreak(A.view);
    expect(texts(net.B).slice(1, 4)).toEqual(["c:Am F       C   G", "e:", "w:Ти святий, Господь"]);
    // Акорди відірвались від слів (між ними порожній) — динаміка лишилась на рядку слів.
    expect(doc(net.B).slice(1, 4)).toEqual(["Am F       C   G / ", " / ", " / Ти святий, Господь"]);
    expect(colorAt(net.B, 3)).toBe("loud");
  });

  it("Backspace на початку слів склеює їх з акордами над ними — виходить рядок слів", () => {
    const { net, A } = setup(ALL, ALL);
    at(A, 2, 0);
    Editor.deleteBackward(A.view);
    expect(texts(net.B)[1]).toBe("w:Am F       C   GТи святий, Господь");
    expect(A.view.selection?.anchor).toEqual({ path: [1, 0], offset: 16 });
  });

  it("Backspace під порожнім рядком прибирає порожній — рядок піднімається цілим, з динамікою", () => {
    const { net, A } = setup(ALL, ALL);
    change(net.A, () => paintLines(net.A, [linesOf(net.A)[4]], "calm", "Оля"));
    at(A, 6, 0);
    Editor.deleteBackward(A.view);
    expect(doc(net.B).slice(3)).toEqual(["F G / Алилуя"]);
    expect(colorAt(net.B, 3)).toBe("calm");
  });

  it("Delete у кінці рядка приєднує наступний", () => {
    const { net, A } = setup(ALL, ALL);
    at(A, 2, 18);
    Editor.deleteForward(A.view);
    expect(texts(net.B)[2]).toBe("w:Ти святий, ГосподьF    C      G     Am");
  });

  it("виділив через кілька рядків і стер — рядки між зникли, останній влився в перший", () => {
    const { net, A } = setup(ALL, ALL);
    Transforms.select(A.view, { anchor: { path: [2, 0], offset: 3 }, focus: { path: [4, 0], offset: 5 } });
    deleteSelection(A);
    expect(texts(net.B).slice(1, 3)).toEqual(["c:Am F       C   G", "w:Ти світло серед ночі"]);
  });

  it("лише акорди: друк в акорди; у порожньому рядку набрані акорди — рядок акордів", () => {
    const { net, A } = setup(CHORDS, ALL);
    at(A, 1, 0);
    Editor.insertText(A.view, "Dm ");
    expect(doc(net.B)[1]).toBe("Dm Am F       C   G / Ти святий, Господь");
    at(A, 3, 0);
    Editor.insertText(A.view, "Em");
    expect(shown(A)[3]).toBe("Em");
    expect(texts(net.B)[5]).toBe("c:Em");
  });
});

describe("чужі правки доходять у видиме дерево", () => {
  it("Герман пише слова, у Олі курсор в іншому рядку — курсор не зрушив, той рядок той самий об'єкт", () => {
    const { A, B } = setup(WORDS, ALL);
    at(A, 2, 5);
    const olyasLine = A.view.children[2];
    at(B, 2, 0);
    Editor.insertText(B.view, "О, ");
    expect(shown(A)[1]).toBe("О, Ти святий, Господь");
    expect(A.view.selection?.anchor).toEqual({ path: [2, 0], offset: 5 });
    expect(A.view.children[2]).toBe(olyasLine);
  });

  it("Герман вставляє рядок вище — курсор Олі переїжджає разом зі своїм рядком", () => {
    const { A, B } = setup(WORDS, ALL);
    at(A, 2, 5);
    at(B, 0, 7);
    Editor.insertBreak(B.view); // Enter у кінці «/Куплет» — новий порожній рядок
    expect(shown(A).slice(0, 3)).toEqual(["/Куплет", "", "Ти святий, Господь"]);
    expect(A.view.selection?.anchor).toEqual({ path: [3, 0], offset: 5 });
  });

  it("Герман пише акорди — у Олі (лише слова) у видимому нічого не змінюється", () => {
    const { A, B } = setup(WORDS, ALL);
    const before = A.view.children;
    at(B, 1, 0);
    Editor.insertText(B.view, "Dm ");
    expect(A.view.children).toBe(before);
  });

  it("Оля бачить лише слова; Герман перетворив рядок слів на акорди — рядок зник з її видимого", () => {
    const { A, B } = setupWith([{ words: "Слава" }, { words: "Алилуя" }], WORDS, ALL);
    Transforms.select(B.view, { anchor: { path: [0, 0], offset: 0 }, focus: { path: [0, 0], offset: 5 } });
    Editor.insertText(B.view, "C G");
    expect(shown(A)).toEqual(["Алилуя"]);
  });
});

describe("правило «/»", () => {
  it("«/» на початку рядка зі словами робить його приміткою (мітка зі вставки, SONG-72); акорди над ним лишаються рядком акордів", () => {
    const { net, A } = setup(ALL, ALL);
    at(A, 2, 0);
    Editor.insertText(A.view, "/");
    expect(texts(net.B).slice(1, 3)).toEqual(["c:Am F       C   G", "n:/Ти святий, Господь"]);
    expect(shown(A)[2]).toBe("/Ти святий, Господь");
  });

  it("у порожньому рядку «/» робить приміткою; деінде «/» звичайний", () => {
    const { net, A } = setup(ALL, ALL);
    at(A, 1, 2);
    Editor.insertText(A.view, "/E");
    expect(doc(net.B)[1]).toBe("Am/E F       C   G / Ти святий, Господь");
    at(A, 5, 0);
    Editor.insertText(A.view, "/Міст");
    expect(texts(net.B)[5]).toBe("n:/Міст");
  });

  it("перед «/» примітки нічого не вставити", () => {
    const { net, A } = setup(ALL, ALL);
    at(A, 0, 0);
    Editor.insertText(A.view, "X");
    expect(doc(net.B)[0]).toBe(" / /Куплет");
  });

  it("конкурентно: Оля пише «/» у порожній рядок, Герман без мережі — «Ми» в той самий", () => {
    const { net, A, B } = setup(ALL, ALL);
    net.unlink();
    at(A, 5, 0);
    Editor.insertText(A.view, "/");
    at(B, 5, 0);
    Editor.insertText(B.view, "Ми");
    net.link();
    expect(texts(net.A)[5]).toBe(texts(net.B)[5]);
    expect(["n:/Ми", "w:Ми/"]).toContain(texts(net.A)[5]);
  });
});

describe("копіювання й вставка — лише текст", () => {
  it("кілька рядків стають рядками; «/Міст» на новому порожньому рядку — примітка", () => {
    const { net, A } = setup(WORDS, ALL);
    at(A, 2, 22);
    A.view.insertData(clipboard("\n/Міст\nНовий рядок"));
    expect(doc(net.B).slice(2, 5)).toEqual(["F    C      G     Am / Твоє світло серед ночі", " / /Міст", " / Новий рядок"]);
    expect(A.view.selection?.anchor).toEqual({ path: [4, 0], offset: 11 });
  });

  it("скопійовані «акорди + слова» вставляються двома рядками й стають парою", () => {
    const { net, A } = setup(ALL, ALL);
    Transforms.select(A.view, { anchor: { path: [1, 0], offset: 0 }, focus: { path: [2, 0], offset: 18 } });
    const copied = selectedText(A.view);
    expect(copied).toBe("Am F       C   G\nТи святий, Господь");
    at(A, 5, 0);
    A.view.insertData(clipboard(copied!));
    expect(doc(net.B)[3]).toBe("Am F       C   G / Ти святий, Господь");
  });

  it("акорди сховано — копія без символів вирівнювання `___` (`DISP-13`)", () => {
    const { net, A } = setup(ALL, WORDS);
    change(net.A, () => replaceIn(net.A, 2, "Ти свя___тий"));
    Transforms.select(A.view, Editor.range(A.view, []));
    expect(selectedText(A.view)).toContain("Ти свя___тий");
    A.setDisplay(WORDS);
    Transforms.select(A.view, Editor.range(A.view, []));
    expect(A.copyText()).toContain("Ти святий");
    expect(A.copyText()).not.toContain("_");
  });

  it("такти, порожній рядок, пара й акорди без слів — кожен рядок своїм видом", () => {
    const { net, A } = setup(ALL, ALL);
    at(A, 5, 0);
    A.view.insertData(clipboard("| Am . | F . |\n\nC   G\nСлава\nD/F# G"));
    expect(texts(net.B).slice(5, 11)).toEqual(["c:| Am . | F . |", "e:", "c:C   G", "w:Слава", "c:D/F# G", "c:F G"]);
  });

  it("вставка посеред рядка — як набір: хвіст рядка — після вставленого", () => {
    const { net, A } = setup(ALL, ALL);
    at(A, 2, 11);
    A.view.insertData(clipboard("о\nмій "));
    expect(texts(net.B).slice(2, 4)).toEqual(["w:Ти святий, о", "w:мій Господь"]);
  });

  it("структурна операція в обхід команд не потрапляє в документ — видиме відкочується", async () => {
    const { net, A } = setup(ALL, ALL);
    const before = doc(net.A);
    const warn = console.warn;
    console.warn = () => {};
    try {
      Transforms.removeNodes(A.view, { at: [1] });
      await new Promise((r) => setTimeout(r, 0));
    } finally {
      console.warn = warn;
    }
    expect(doc(net.A)).toEqual(before);
    expect(shown(A)[1]).toBe("Am F       C   G");
  });
});

describe("зміни моделі в обхід видимого", () => {
  it("видалили рядок прямо в моделі — видиме підтягується одразу (подія Yjs)", () => {
    const { net, A } = setup(WORDS, ALL);
    change(net.A, () => removeLine(net.A, 2));
    expect(shown(A)).toEqual(["/Куплет", "Твоє світло серед ночі", "", "Алилуя"]);
  });

  it("пофарбували рядок у моделі — видиме дерево не перебудовується (динаміка не в дереві Slate)", () => {
    const { net, A } = setup(ALL, ALL);
    const before = A.view.children;
    change(net.A, () => paintLines(net.A, [linesOf(net.A)[1]], "loud", "Оля"));
    expect(A.view.children).toBe(before);
  });
});
