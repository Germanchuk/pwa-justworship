/**
 * Що копіюється в буфер як простий текст: виділене рядок за рядком
 * (`SONG-70`), як його читає вставка (`rules/paste.ts`). Примітки й доріжки
 * не копіюються. Копія — як на екрані (Вова 2026-12-25): акорди сховано —
 * символів вирівнювання `___` у словах немає (`DISP-13`).
 */
import { Editor, Node, Range } from "slate";
import { textKind, withoutPads } from "../model";
import type { ViewState } from "./state";

type WithFragment = { setFragmentData?: (data: DataTransfer, origin?: string) => void };

/** Текст виділеного: рядок за рядком, через перенос; `noPads` — без `___` у словах. */
export function selectedText(view: Editor, noPads = false): string | null {
  const sel = view.selection;
  if (!sel || Range.isCollapsed(sel)) return null;
  return Array.from(Editor.nodes(view, { at: sel, match: (_, path) => path.length === 1 }), ([, path]) => {
    const piece = Range.intersection(sel, Editor.range(view, path));
    if (!piece) return "";
    const [start, end] = Range.edges(piece);
    const line = Node.string(Node.get(view, path));
    return noPads && textKind(line) === "words" ? withoutPads(line, start.offset, end.offset) : line.slice(start.offset, end.offset);
  }).join("\n");
}

/** Простий текст копіювання — з видимого дерева; решту (HTML, фрагмент Slate) лишає slate-react. */
export function installCopy(s: ViewState) {
  const view = s.view as typeof s.view & WithFragment;
  const { setFragmentData } = view;
  if (!setFragmentData) return; // редактор без slate-react (тести) — копіювати нікуди
  view.setFragmentData = (data, origin) => {
    setFragmentData(data, origin);
    const noPads = !s.display.chords;
    const text = selectedText(view, noPads);
    if (text !== null) data.setData("text/plain", text);
    // Копія з форматуванням — з DOM, де сховане лише нульового розміру: у чужому застосунку воно б з'явилось.
    const html = noPads ? data.getData("text/html") : "";
    if (html.includes("data-pad")) {
      const copy = new DOMParser().parseFromString(html, "text/html");
      copy.querySelectorAll("[data-pad]").forEach((el) => el.remove());
      data.setData("text/html", copy.body.innerHTML);
    }
  };
}
