/**
 * Місток: видиме дерево Slate поверх моделі пісні (ADR-0007, ADR-0013).
 *
 * Модель (`model`) — єдине джерело правди. Видиме дерево — звичайний
 * редактор Slate, який бачить користувач: рядки тексту, які він вибрав
 * бачити. Slate не знає про сховане, тож навігація, виділення й видалення в
 * ньому рідні, а сховане не правиться.
 *
 * Частини:
 *  - `projection.ts`  — що з моделі бачить ця людина;
 *  - `positions.ts`   — місце у видимому ↔ місце в моделі ↔ позиція Yjs;
 *  - `to-model/`      — друк іде в модель тією самою правкою (`typing.ts`),
 *                       решта — правилами моделі (`commands.ts`);
 *  - `from-model/`    — будь-яка зміна моделі (своя, чужа, undo) приходить
 *                       подією Yjs: склад рядків (`align.ts`), точний текст
 *                       (`deltas.ts`);
 *  - `to-model/paint.ts` — мазок динаміки збоку рядка (поза Slate);
 *  - `history.ts`     — undo/redo з курсором «до» і «після»;
 *  - `clipboard.ts`   — що копіюється в буфер як простий текст.
 */
import * as Y from "yjs";
import { createEditor, Editor, Point, Range } from "slate";
import type { LaneType, Pos, Song } from "../model";
import { installCopy, selectedText } from "./clipboard";
import { alignLines, rebuild } from "./from-model/align";
import { observeModel } from "./from-model/observe";
import { setupHistory } from "./history";
import { indexOf, toModel, toView } from "./positions";
import { isShown, isTextShown, LaneDisplay } from "./projection";
import { COMMAND, quietly, TYPING, ViewState } from "./state";
import { installCommands } from "./to-model/commands";
import { installPaint, Paint } from "./to-model/paint";
import { interceptTyping } from "./to-model/typing";

export type { LaneDisplay } from "./projection";

export type LaneView = {
  /** Редактор, який бачить і править користувач. */
  view: Editor;
  setDisplay: (display: LaneDisplay) => void;
  /** Номер рядка тексту моделі для рядка видимого (−1 — такого вже немає). */
  modelLine: (vln: number) => number;
  /** Чи видно доріжку рядка пісні (`words` / `chords` — їхній рядок тексту). */
  isShown: (line: number, lane: LaneType) => boolean;
  /** Чи видно (і можна правити) рядок тексту. */
  isTextShown: (line: number) => boolean;
  toModel: (p: Point) => Pos;
  toView: (p: Pos) => Point | null;
  /** Виділення видимого → шматки по рядках тексту в моделі. */
  modelPieces: (r: Range) => { anchor: Pos; focus: Pos }[];
  /** Пофарбувати рядки динамікою (`null` — стерти) — один крок undo. */
  paint: Paint;
  /** Зміна поза Slate (шапка, доріжки пісні) — одна транзакція, один крок undo. */
  change: (fn: () => void) => void;
  /** Текст виділеного, як його кладе в буфер копіювання. */
  copyText: () => string | null;
  undoManager: Y.UndoManager;
  destroy: () => void;
};

export function createLaneView(song: Song, display: LaneDisplay, opts: { base?: () => Editor } = {}): LaneView {
  const s: ViewState = {
    song,
    view: (opts.base ?? createEditor)(),
    display,
    lines: [],
    sources: [],
    syncing: false,
    // Список доріжок — теж у undo: додав чи переставив доріжку — скасував.
    // Задуми динаміки — у своїй мапі (`plans`): мазок — теж крок undo.
    undoManager: new Y.UndoManager([song.text, song.doc.getMap("lanes"), song.doc.getMap("plans")], { trackedOrigins: new Set([TYPING, COMMAND]) }),
  };
  const history = setupHistory(s);
  interceptTyping(s, history);
  installCommands(s, history);
  installCopy(s);
  const paint = installPaint(s, history);
  const unobserve = observeModel(s);
  rebuild(s);

  return {
    view: s.view,
    setDisplay: (next) => {
      s.display = next;
      quietly(s, () => alignLines(s));
    },
    modelLine: (vln) => (s.sources[vln] ? indexOf(s, s.sources[vln]) : -1),
    isShown: (ln, lane) => isShown(song, s.display, ln, lane),
    isTextShown: (ln) => isTextShown(s, ln),
    toModel: (p) => toModel(s, p),
    toView: (p) => toView(s, p),
    modelPieces: (r) =>
      Array.from(Editor.nodes(s.view, { at: r, match: (_, path) => path.length === 1 }), ([, path]) => Range.intersection(r, Editor.range(s.view, path)))
        .filter((piece): piece is Range => !!piece && Range.isExpanded(piece))
        .map((piece) => ({ anchor: toModel(s, piece.anchor), focus: toModel(s, piece.focus) })),
    paint,
    change: (fn) => {
      history.before();
      s.undoManager.stopCapturing();
      s.song.doc.transact(fn, COMMAND);
      s.undoManager.stopCapturing();
      history.after();
    },
    copyText: () => selectedText(s.view),
    undoManager: s.undoManager,
    destroy: () => {
      unobserve();
      s.undoManager.destroy();
    },
  };
}
