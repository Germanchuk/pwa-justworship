/**
 * Курсор в історії правок. Сама історія — одна на пісню (`model/history.ts`):
 * скасовує лише правки цього учасника, хоч би де він їх зробив. Як у
 * withYHistory, крок, який зробили у видимому, пам'ятає два курсори: «до»
 * (куди повертає undo) і «після» (куди повертає redo).
 */
import * as Y from "yjs";
import { Range, Transforms } from "slate";
import { redo, undo } from "../model";
import { fromRelative, toModel, toRelative } from "./positions";
import { quietly, ViewState } from "./state";

type RelativeRange = { anchor: Y.RelativePosition; focus: Y.RelativePosition } | null;
type StackItem = { meta: Map<string, RelativeRange> };
type StackEvent = { stackItem: StackItem; type: "undo" | "redo" };

export type History = {
  /** Перед власною правкою: запам'ятати курсор «до». */
  before: () => void;
  /** Після власної правки, коли курсор уже на місці: запам'ятати курсор «після». */
  after: () => void;
  /** Видиме більше не стежить за історією (сама історія живе далі). */
  detach: () => void;
};

export function setupHistory(s: ViewState): History {
  const { view, undoManager } = s;
  const relative = (sel: Range | null): RelativeRange =>
    sel && { anchor: toRelative(s, toModel(s, sel.anchor)), focus: toRelative(s, toModel(s, sel.focus)) };

  let selectionBefore: RelativeRange = null;
  /** Правку робить видиме — між `before` і `after`; правки поза ним (смуга, примітки, шапка) курсора не мають. */
  let editing = false;
  /** Крок історії, який створила або доповнила остання власна правка. */
  let touched: StackItem | null = null;

  const own = () => editing && !undoManager.undoing && !undoManager.redoing;
  const added = ({ stackItem }: StackEvent) => {
    if (!own()) return; // крок, створений самим undo/redo, заповнює «popped» нижче
    stackItem.meta.set("selectionBefore", selectionBefore);
    touched = stackItem;
  };
  const updated = ({ stackItem }: StackEvent) => {
    if (own()) touched = stackItem; // «до» лишається від першої правки кроку
  };
  const popped = ({ stackItem, type }: StackEvent) => {
    // Зворотний крок: його undo — туди, де був цей крок «після», і навпаки.
    const inverse = type === "undo" ? undoManager.redoStack : undoManager.undoStack;
    const item = inverse[inverse.length - 1] as unknown as StackItem | undefined;
    item?.meta.set("selectionBefore", stackItem.meta.get("selection") ?? null);
    item?.meta.set("selection", stackItem.meta.get("selectionBefore") ?? null);

    // Курсор повертаємо, лише якщо він є: у читанні його немає (`MODE-30`).
    const sel = view.selection && stackItem.meta.get("selectionBefore");
    const anchor = sel && fromRelative(s, sel.anchor);
    const focus = sel && fromRelative(s, sel.focus);
    if (anchor && focus) quietly(s, () => Transforms.select(view, { anchor, focus }));
  };
  undoManager.on("stack-item-added", added);
  undoManager.on("stack-item-updated", updated);
  undoManager.on("stack-item-popped", popped);
  // Клавіші й «Скасувати» системи в самому редакторі (slate-react кличе `undo`/`redo`).
  Object.assign(view, { undo: () => undo(s.song), redo: () => redo(s.song) });

  return {
    before: () => {
      selectionBefore = relative(view.selection);
      touched = null;
      editing = true;
    },
    after: () => {
      touched?.meta.set("selection", relative(view.selection));
      touched = null;
      editing = false;
    },
    detach: () => {
      undoManager.off("stack-item-added", added);
      undoManager.off("stack-item-updated", updated);
      undoManager.off("stack-item-popped", popped);
    },
  };
}
