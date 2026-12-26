/**
 * Усе структурне — Enter, склеювання, видалення виділеного, вставка — правилами
 * моделі (`model/rules`), а не в Slate. Видиме лише покаже результат подією Yjs.
 * Поводиться як звичайний текст: попереджень немає, страховка — undo (ADR-0013).
 */
import { Node, Range, Transforms } from "slate";
import { backspaceAtLineStart, deleteAtLineEnd, deleteRange, followPads, insertPlainText, insertText, Pos, slashAllowed, splitLine, textLine, textLines, undoable } from "../../model";
import type { History } from "../history";
import { toModel, toView } from "../positions";
import { quietly, ViewState } from "../state";

export function installCommands(s: ViewState, history: History) {
  const { song, view } = s;

  /** Правило моделі з курсором видимого; окремий крок undo; курсор — куди скаже правило. */
  const command = (run: (anchor: Pos, focus: Pos) => Pos | null) => {
    const sel = view.selection;
    if (!sel) return;
    const [anchor, focus] = [toModel(s, sel.anchor), toModel(s, sel.focus)];
    history.before();
    let caret: Pos | null = null;
    undoable(song, () => {
      const [was, lines] = [textLine(song, anchor.line).text, textLines(song).length];
      caret = run(anchor, focus);
      // Правка в межах рядка: пробіли акордів — за `_`, які в ньому з'явились чи зникли (`SONG-189`).
      if (focus.line === anchor.line && textLines(song).length === lines) followPads(song, anchor.line, was);
    });
    const at = caret && toView(s, caret);
    if (at) quietly(s, () => Transforms.select(view, at));
    history.after();
  };
  /** Спершу стерти виділене (якщо є), потім правило в точці, що лишилась. */
  const collapsed = (anchor: Pos, focus: Pos) => (Range.isExpanded(view.selection!) ? deleteRange(song, anchor, focus) : anchor);

  const { deleteBackward, deleteForward } = view;
  view.insertText = (text) => {
    const sel = view.selection;
    if (!sel) return;
    if (Range.isExpanded(sel)) return command((a, f) => insertText(song, collapsed(a, f), text));
    if (slashAllowed(song, toModel(s, sel.anchor))) Transforms.insertText(view, text);
  };
  view.insertBreak = () => command((a, f) => splitLine(song, collapsed(a, f)));
  // На межі рядка — склеїти з сусіднім. Правка бачить усі рядки тексту (`MODE-30`).
  view.deleteBackward = (unit) => {
    const sel = view.selection;
    if (sel && Range.isCollapsed(sel) && sel.anchor.offset === 0) {
      return command((a) => backspaceAtLineStart(song, a));
    }
    deleteBackward(unit);
  };
  view.deleteForward = (unit) => {
    const sel = view.selection;
    if (sel && Range.isCollapsed(sel) && sel.anchor.offset === Node.string(Node.get(view, sel.anchor.path)).length) {
      return command((a) => deleteAtLineEnd(song, a));
    }
    deleteForward(unit);
  };
  view.deleteFragment = () => command((a, f) => deleteRange(song, a, f));
  view.insertData = (data) => {
    const text = data.getData("text/plain");
    if (text) command((a, f) => insertPlainText(song, collapsed(a, f), text));
  };
}
