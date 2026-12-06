/**
 * Фарбування динаміки — не через Slate: зона збоку рядка поза текстом. Один
 * мазок пальцем — одна правка моделі (задуми доріжки динаміки, `paintLines`)
 * і один крок undo.
 */
import { DynamicsLayer, DynamicsStepKey, Line, paintLines } from "../../model";
import type { History } from "../history";
import { COMMAND, ViewState } from "../state";

/** Пофарбувати рядки `lines` у шарі `layer` (`key` null — гумка); `author` — хто фарбує. */
export type Paint = (lines: Line[], key: DynamicsStepKey | null, layer: DynamicsLayer, author: string) => void;

export function installPaint(s: ViewState, history: History): Paint {
  return (lines, key, layer, author) => {
    history.before();
    s.undoManager.stopCapturing();
    s.song.doc.transact(() => paintLines(s.song, lines, key, layer, author), COMMAND);
    s.undoManager.stopCapturing();
    history.after();
  };
}
