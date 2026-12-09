/** Склад рядків видимого дерева — за моделлю. */
import { Transforms } from "slate";
import { textLines } from "../../model";
import { project, viewNode } from "../projection";
import type { ViewState } from "../state";

/**
 * Маркери — ті самі об'єкти, тож незмінні початок і кінець списку
 * вирівнюються за ідентичністю, а різниця посередині — це додані й прибрані
 * рядки. Повертає маркери рядків, зібраних наново з моделі: їхні дельти вже
 * враховано.
 */
export function alignLines(s: ViewState): Set<unknown> {
  const { view } = s;
  const prev = s.sources;
  const next = project(s);
  let pre = 0;
  while (pre < prev.length && pre < next.length && prev[pre] === next[pre].line) pre++;
  let suf = 0;
  while (suf < prev.length - pre && suf < next.length - pre && prev[prev.length - 1 - suf] === next[next.length - 1 - suf].line) suf++;

  const fresh = new Set<unknown>();
  for (let i = prev.length - suf - 1; i >= pre; i--) Transforms.removeNodes(view, { at: [i] });
  for (let i = pre; i < next.length - suf; i++) {
    Transforms.insertNodes(view, viewNode(next[i]), { at: [i] });
    fresh.add(next[i].line);
  }
  s.sources = next.map((t) => t.line);
  return fresh;
}

/** Зібрати видиме наново з моделі — на старті й коли щось пройшло в обхід правил. */
export function rebuild(s: ViewState) {
  s.lines = textLines(s.song);
  const next = project(s);
  s.sources = next.map((t) => t.line);
  s.view.children = next.map(viewNode) as never;
  s.view.selection = null;
  s.view.onChange();
}
