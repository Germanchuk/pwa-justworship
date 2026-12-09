/** Спільне для тестів ядра: два учасники, у кожного своє видиме дерево. */
import { Editor, Node, Transforms } from "slate";
import { docLines, makePair } from "./harness";
import { createLaneView, LaneDisplay, LaneView } from "../bridge/laneView";
import { colorAt, layout, LineInit, Song, textLines } from "../model";

export const ALL: LaneDisplay = { words: true, chords: true };
export const WORDS: LaneDisplay = { words: true, chords: false };
export const CHORDS: LaneDisplay = { words: false, chords: true };
export const NONE: LaneDisplay = { words: false, chords: false };

export function setup(seed: LineInit[], a: LaneDisplay = ALL, b: LaneDisplay = ALL) {
  const net = makePair(seed);
  return { net, A: createLaneView(net.A, a), B: createLaneView(net.B, b) };
}

/** Видиме дерево: рядок тексту за рядком. */
export const shown = (h: LaneView) => h.view.children.map((l) => Node.string(l));

/** Документ рядками пісні «акорди / слова». */
export const doc = (song: Song) => docLines(song);

/** Документ рядками тексту, вид — першою літерою: `c:Am`, `w:слова`, `n:/Приспів`, `e:`. */
export const texts = (song: Song) => textLines(song).map((t) => `${t.kind[0]}:${t.text}`);

/** Документ з динамікою — для перевірки атрибутів рядка. */
export const rows = (song: Song) =>
  layout(song).map((l, ln) => ({ chords: l.chords, words: l.words, dynamics: colorAt(song, ln, null) }));

/** Поставити курсор у видимому дереві: рядок (номер у видимому), символ. */
export const at = (h: LaneView, ln: number, offset: number) => Transforms.select(h.view, { path: [ln, 0], offset });

/** Тік між діями — як між справжніми подіями введення. */
export const tick = () => new Promise((r) => setTimeout(r, 0));

/** Стерти виділене (Backspace по виділенню). */
export const deleteSelection = (h: LaneView) => Editor.deleteFragment(h.view);
