/**
 * Переклад позицій: точка у видимому дереві ↔ місце в моделі (рядок тексту,
 * символ) ↔ відносна позиція Yjs (живе при чужих правках — для undo).
 */
import * as Y from "yjs";
import type { Point } from "slate";
import { Line, lineOfIndex, Pos } from "../model";
import type { ViewState } from "./state";

export const indexOf = (s: ViewState, line: Line) => s.lines.findIndex((l) => l.line === line);

/** Точка видимого → місце в моделі. */
export const toModel = (s: ViewState, { path: [vln], offset }: Point): Pos => ({ line: indexOf(s, s.sources[vln]), offset });

/** `null` — цього рядка людина не бачить. */
export function toView(s: ViewState, { line, offset }: Pos): Point | null {
  const vln = s.lines[line] ? s.sources.indexOf(s.lines[line].line) : -1;
  return vln < 0 ? null : { path: [vln, 0], offset };
}

/**
 * Місце в моделі → відносна позиція Yjs. У кінці рядка позиція тримається
 * символу ліворуч (як у @slate-yjs): інакше вона чіплялась би за маркер
 * наступного рядка, і чужий Enter у кінці рядка переносив би її в новий.
 */
export function toRelative(s: ViewState, { line, offset }: Pos): Y.RelativePosition {
  const l = s.lines[line];
  const assoc = offset === l.text.length ? -1 : 0;
  return Y.createRelativePositionFromTypeIndex(s.song.text, l.at + 1 + offset, assoc);
}

/** Відносна позиція Yjs → точка у видимому; `null` — місця вже немає або його не видно. */
export function fromRelative(s: ViewState, rel: Y.RelativePosition): Point | null {
  const abs = Y.createAbsolutePositionFromRelativePosition(rel, s.song.doc);
  if (!abs || abs.type !== s.song.text) return null;
  const ln = lineOfIndex(s.lines, abs.index);
  return ln < 0 ? null : toView(s, { line: ln, offset: abs.index - s.lines[ln].at - 1 });
}
