/**
 * Будь-яка зміна моделі — своя команда, чужа правка з мережі, undo — приходить
 * подією Yjs і тут доходить у видиме: спершу склад рядків, потім текст.
 */
import * as Y from "yjs";
import { textLines, TYPING } from "../../model";
import { quietly, ViewState } from "../state";
import { alignLines } from "./align";
import { applyTextDelta } from "./deltas";

/** Підписатися на модель; повертає відписку. */
export function observeModel(s: ViewState) {
  const onChange = (events: Y.YEvent<Y.AbstractType<unknown>>[], tx: Y.Transaction) => {
    const before = s.lines;
    s.lines = textLines(s.song);
    quietly(s, () => {
      const fresh = alignLines(s);
      if (tx.origin === TYPING) return; // власний друк видиме вже показало
      // Доріжки, примітки — не в дереві Slate; текст — лише спільний текст пісні.
      events.forEach((e) => e instanceof Y.YTextEvent && e.target === s.song.text && applyTextDelta(s, e.delta, before, fresh));
    });
  };
  s.song.text.observeDeep(onChange);
  return () => s.song.text.unobserveDeep(onChange);
}
