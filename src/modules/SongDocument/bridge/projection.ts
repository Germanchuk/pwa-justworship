/**
 * Проєкція: які рядки тексту моделі бачить конкретна людина. Вертикальний
 * редактор — лише текст (ADR-0013): рядок видимого дерева — один рядок
 * тексту; рядки акордів чи слів можна сховати, каркас (структурні примітки й
 * порожні рядки) видно завжди (`DISP-10`).
 */
import { Node } from "slate";
import { isBuiltinKind, layout, songLanes, textLines, type Song, type TextLine } from "../model";
import { textOfLane } from "../model/notes/marks";
import type { ViewState } from "./state";

export type LaneDisplay = {
  readonly words: boolean;
  readonly chords: boolean;
  /** id доданих доріжок, яких людина не бачить (смуга). */
  readonly hidden?: readonly string[];
  /** Масштаб показу ударів — комірок у цілій ноті (`ZOOMS`, особисте, як капо). */
  readonly zoom?: number;
};

/** Чи видно рядок тексту за вибором людини. */
export const shownText = (t: TextLine, display: LaneDisplay) =>
  t.kind === "chords" ? display.chords : t.kind === "words" ? display.words : true;

export const viewNode = (t: TextLine) => ({ type: "line", children: [{ text: t.text }] }) as unknown as Node;

/** Видимі рядки тексту для поточних рядків моделі. */
export const project = (s: ViewState) => s.lines.filter((t) => shownText(t, s.display));

/** Чи видно (і можна правити) рядок тексту. Посеред команди модель змінюється — тож завжди свіжі рядки. */
export function isTextShown(s: ViewState, tl: number) {
  const t = textLines(s.song)[tl];
  return !!t && shownText(t, s.display);
}

/** Чи видно доріжку рядка пісні: слова й акорди — їхній рядок тексту; додані доріжки вертикально не показуються. */
export function isShown(song: Song, display: LaneDisplay, ln: number, lane: string) {
  if (!layout(song)[ln]) return false;
  if (lane !== "words" && lane !== "chords") return false;
  const tl = textOfLane(song, ln, lane);
  const t = textLines(song)[tl];
  return !!t && shownText(t, display);
}

/** Доріжки рядка пісні, які людина бачить у смузі, — згори донизу в порядку пісні. */
export const shownLanes = (song: Song, display: LaneDisplay): string[] =>
  songLanes(song.doc).flatMap((l) =>
    (isBuiltinKind(l.kind) ? display[l.kind as "words" | "chords"] : !display.hidden?.includes(l.id)) ? [l.id] : [],
  );
