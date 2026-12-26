/**
 * Друк і стирання символу: видиме застосовує операцію саме, у модель іде та
 * сама правка тексту — без перемальовування рядка. Будь-яка інша операція
 * Slate, що прийшла в обхід правил, відкочується: видиме збирається з моделі.
 */
import { dropPads, eraseIn, insertIn, textLine, TYPING, undoable } from "../../model";
import { rebuild } from "../from-model/align";
import type { History } from "../history";
import { toModel } from "../positions";
import type { ViewState } from "../state";

export function interceptTyping(s: ViewState, history: History) {
  const { song, view } = s;
  const { apply } = view;
  let rebuildQueued = false;

  view.apply = (op) => {
    if (s.syncing || op.type === "set_selection") return apply(op);
    if (op.type === "insert_text" || op.type === "remove_text") {
      const at = toModel(s, { path: op.path, offset: op.offset });
      history.before();
      const was = textLine(song, at.line).text;
      apply(op);
      song.doc.transact(() => {
        if (op.type === "insert_text") insertIn(song, at, op.text);
        else eraseIn(song, at.line, at.offset, at.offset + op.text.length);
      }, TYPING);
      // Разом із поділом від кнопки зникає його пробіл в акордах — окремою правкою, бо свій друк видиме з моделі не перечитує; крок undo один.
      if (op.type === "remove_text" && op.text.includes("_")) undoable(song, () => dropPads(song, at.line, was), { merge: true });
      history.after();
      return;
    }
    // Щось змінило структуру видимого в обхід правил — відкочуємо видиме до моделі.
    apply(op);
    if (!rebuildQueued) {
      rebuildQueued = true;
      console.warn(`laneView: операція «${op.type}» не через правила — видиме відкочено до документа`);
      queueMicrotask(() => {
        rebuildQueued = false;
        rebuild(s);
      });
    }
  };

  // Видиме — проєкція валідної моделі, нормалізувати нічого.
  view.normalizeNode = () => {};
}
