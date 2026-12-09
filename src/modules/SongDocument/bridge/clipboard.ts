/**
 * Що копіюється в буфер як простий текст: виділене рядок за рядком
 * (`SONG-70`), як його читає вставка (`rules/paste.ts`). Примітки й доріжки
 * не копіюються.
 */
import { Editor, Node, Range } from "slate";
import type { ViewState } from "./state";

type WithFragment = { setFragmentData?: (data: DataTransfer, origin?: string) => void };

/** Текст виділеного: рядок за рядком, через перенос. */
export function selectedText(view: Editor): string | null {
  const sel = view.selection;
  if (!sel || Range.isCollapsed(sel)) return null;
  return Array.from(Editor.nodes(view, { at: sel, match: (_, path) => path.length === 1 }), ([, path]) => {
    const piece = Range.intersection(sel, Editor.range(view, path));
    if (!piece) return "";
    const [start, end] = Range.edges(piece);
    return Node.string(Node.get(view, path)).slice(start.offset, end.offset);
  }).join("\n");
}

/** Простий текст копіювання — з видимого дерева; решту (HTML, фрагмент Slate) лишає slate-react. */
export function installCopy(s: ViewState) {
  const view = s.view as typeof s.view & WithFragment;
  const { setFragmentData } = view;
  if (!setFragmentData) return; // редактор без slate-react (тести) — копіювати нікуди
  view.setFragmentData = (data, origin) => {
    setFragmentData(data, origin);
    const text = selectedText(view);
    if (text !== null) data.setData("text/plain", text);
  };
}
