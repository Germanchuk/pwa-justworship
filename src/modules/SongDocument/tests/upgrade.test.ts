/**
 * Перенесення пісні на вільні рядки (ADR-0013): акорди з доріжки маркера
 * стають рядком тексту, вигляд пісні — той самий.
 */
import * as Y from "yjs";
import { describe, expect, it } from "vitest";
import { addLane, cellsOf, hasChordSlots, layout, liftChords, linesOf, newLine, resolveNotes, Song, songOf, textLines } from "../model";
import { rel } from "../model/notes/marks";

type Legacy = { chords?: string; words: string };

/** Пісня, записана до ADR-0013: акорди — у слоті `chords` маркера. */
function legacy(rows: Legacy[]): Song {
  const song = songOf(new Y.Doc());
  song.doc.transact(() => {
    rows.forEach(({ chords = "", words }) => {
      const line = newLine();
      const slot = new Y.Map<unknown>();
      slot.set("text", new Y.Text(chords));
      slot.set("notes", new Y.Map());
      line.set("chords", slot);
      song.text.insertEmbed(song.text.length, line);
      song.text.insert(song.text.length, words);
    });
  });
  return song;
}

const texts = (song: Song) => textLines(song).map((t) => `${t.kind[0]}:${t.text}`);
const lift = (song: Song) => {
  let report!: ReturnType<typeof liftChords>;
  song.doc.transact(() => (report = liftChords(song)));
  return report;
};

describe("liftChords", () => {
  it("акорди над словами — рядок акордів перед словами; рядок пісні той самий, головний маркер — слів", () => {
    const song = legacy([{ chords: "Am  F", words: "Ти святий" }, { words: "Господь" }]);
    const anchors = linesOf(song);
    expect(hasChordSlots(song)).toBe(true);
    const report = lift(song);
    expect(texts(song)).toEqual(["c:Am  F", "w:Ти святий", "w:Господь"]);
    expect(layout(song).map((l) => [l.chords, l.words])).toEqual([
      ["Am  F", "Ти святий"],
      ["", "Господь"],
    ]);
    expect(linesOf(song)).toEqual(anchors);
    expect(hasChordSlots(song)).toBe(false);
    expect(report).toMatchObject({ lifted: 1, notChords: [], joined: [], overNote: [], lostNotes: 0 });
  });

  it("рядок самих акордів — акорди в текст того самого маркера; доріжки на ньому лишаються", () => {
    const song = legacy([{ chords: "G  D", words: "" }, { chords: "Em", words: "Алилуя" }]);
    let tab = "";
    song.doc.transact(() => (tab = addLane(song, "tab", linesOf(song))));
    const first = linesOf(song)[0];
    song.doc.transact(() => cellsOf(first, tab)!.set("1.1/6", "3"));
    lift(song);
    expect(texts(song)).toEqual(["c:G  D", "c:Em", "w:Алилуя"]);
    expect(linesOf(song)[0]).toBe(first);
    expect(cellsOf(linesOf(song)[0], tab)!.get("1.1/6")).toBe("3");
  });

  it("звіт: не-акорди стануть словами; рядок самих акордів злипнеться зі словами; акорди над /приміткою", () => {
    const song = legacy([
      { chords: "і на А тиц тиц", words: "Ти святий" },
      { chords: "C  G", words: "" },
      { words: "Господь" },
      { chords: "Am", words: "/Приспів" },
    ]);
    const report = lift(song);
    expect(texts(song)).toEqual(["w:і на А тиц тиц", "w:Ти святий", "c:C  G", "w:Господь", "c:Am", "n:/Приспів"]);
    expect(report).toMatchObject({ lifted: 3, notChords: ["і на А тиц тиц"], joined: ["C  G ⟶ Господь"], overNote: ["Am ⟶ /Приспів"] });
  });

  it("примітка на акордах переїжджає на маркер рядка акордів і позначає ті самі символи", () => {
    const song = legacy([{ chords: "Am  F   C", words: "Ти святий" }]);
    const slot = linesOf(song)[0].get("chords") as Y.Map<unknown>;
    const text = slot.get("text") as Y.Text;
    song.doc.transact(() =>
      (slot.get("notes") as Y.Map<unknown>).set("n", {
        id: "n",
        author: "Оля",
        visibleFor: ["Оля"],
        color: "#F5C518",
        body: "тихо",
        anchor: rel(text, 4, 0),
        focus: rel(text, 5, -1),
        quote: "F",
      }),
    );
    lift(song);
    expect(resolveNotes(song, null, () => true).map((n) => [n.note.id, n.lane, n.at])).toEqual([["n", "chords", { line: 0, from: 4, to: 5 }]]);
  });

  it("пісня, вже перенесена, — нічого не міняє", () => {
    const song = legacy([{ chords: "Am", words: "Ти" }]);
    lift(song);
    const before = Y.encodeStateAsUpdate(song.doc);
    const report = lift(song);
    expect(report.lifted).toBe(0);
    expect(Y.encodeStateAsUpdate(song.doc)).toEqual(before);
  });
});
