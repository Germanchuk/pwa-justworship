/**
 * Що копіюється в буфер як простий текст: виділене рядок за рядком
 * (`SONG-70`), як його читає вставка (`rules/paste.ts`). Примітки й доріжки
 * не копіюються. Копія — як на екрані (Вова 2026-12-25): акорди сховано —
 * символів вирівнювання `___` у словах немає (`DISP-13`); у читанні немає
 * знаків складу (`SONG-189`).
 */
import { Editor, Node, Range } from "slate";
import { hiddenCuts, padsOf, textKind, without, type Chars } from "../model";
import { indexOf } from "./positions";
import type { ViewState } from "./state";

type WithFragment = { setFragmentData?: (data: DataTransfer, origin?: string) => void };
/** Символи рядка видимого, яких людина зараз не бачить. */
type Hidden = (vln: number, text: string) => readonly Chars[];

/** Сховане в цьому вигляді: `___` без акордів, знаки складу в читанні. */
export const hiddenOf =
  (s: ViewState): Hidden =>
  (vln, text) => [
    ...(!s.display.chords && textKind(text) === "words" ? padsOf(text) : []),
    ...(!s.display.cuts && s.sources[vln] ? (hiddenCuts(s.song)[indexOf(s, s.sources[vln])] ?? []) : []),
  ];

/** Текст виділеного: рядок за рядком, через перенос; без символів `hidden`. */
export function selectedText(view: Editor, hidden: Hidden = () => []): string | null {
  const sel = view.selection;
  if (!sel || Range.isCollapsed(sel)) return null;
  return Array.from(Editor.nodes(view, { at: sel, match: (_, path) => path.length === 1 }), ([, path]) => {
    const piece = Range.intersection(sel, Editor.range(view, path));
    if (!piece) return "";
    const [start, end] = Range.edges(piece);
    const line = Node.string(Node.get(view, path));
    const from = start.offset;
    return without(line.slice(from, end.offset), hidden(path[0], line).map(([a, b]): Chars => [a - from, b - from]));
  }).join("\n");
}

/** Простий текст копіювання — з видимого дерева; решту (HTML, фрагмент Slate) лишає slate-react. */
export function installCopy(s: ViewState) {
  const view = s.view as typeof s.view & WithFragment;
  const { setFragmentData } = view;
  if (!setFragmentData) return; // редактор без slate-react (тести) — копіювати нікуди
  view.setFragmentData = (data, origin) => {
    setFragmentData(data, origin);
    const text = selectedText(view, hiddenOf(s));
    if (text !== null) data.setData("text/plain", text);
    // Копія з форматуванням — з DOM, де сховане лише нульового розміру: у чужому застосунку воно б з'явилось.
    const html = data.getData("text/html");
    if (html.includes("data-pad")) {
      const copy = new DOMParser().parseFromString(html, "text/html");
      copy.querySelectorAll("[data-pad]").forEach((el) => el.remove());
      data.setData("text/html", copy.body.innerHTML);
    }
  };
}
