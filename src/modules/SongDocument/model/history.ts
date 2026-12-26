/**
 * Історія власних правок (`COLLAB-9`, `COLLAB-11`–`COLLAB-13`, `SONG-65`) — один
 * `Y.UndoManager` на пісню, спільний для обох редакторів: вертикального
 * (Slate, `bridge/`) і смуги. Скасовує лише правки цього учасника — зроблені
 * з походженням `TYPING` (друк у Slate) чи `COMMAND` (усе інше, `undoable`).
 *
 * В історії — усе спільне: текст пісні з маркерами рядків (а на них клітинки
 * доріжок і примітки), доріжки (`lanes`), час складів (`vocal`), шапка (`meta`)
 * і задуми (`plans`).
 * Особистого (капо, сховані доріжки, масштаб, темп, порядок доріжок) — немає:
 * це вигляд, а не правка пісні.
 */
import * as Y from "yjs";
import { metaMapOf } from "./meta";
import type { Song } from "./song";
import { sungTimeMap } from "./sungTime";

/** Походження правок цього учасника: друк у Slate (видиме вже його показало) і решта. */
export const TYPING = Symbol("друк");
export const COMMAND = Symbol("команда");

const histories = new WeakMap<Y.Doc, Y.UndoManager>();

/** Історія правок цього учасника в пісні; гине разом із документом. */
export function historyOf(song: Song): Y.UndoManager {
  let um = histories.get(song.doc);
  if (!um) {
    const { doc } = song;
    um = new Y.UndoManager([song.text, doc.getMap("lanes"), sungTimeMap(doc), metaMapOf(doc), doc.getMap("plans")], {
      trackedOrigins: new Set([TYPING, COMMAND]),
    });
    histories.set(doc, um);
  }
  return um;
}

/**
 * Власна правка пісні — одна транзакція й окремий крок undo. `merge` — друк у
 * полі (назва, текст примітки чи задуму) і правки одного жесту (`undoGroup`):
 * зливаються з попередньою правкою, як друк у редакторі, а не крок на літеру.
 */
export function undoable(song: Song, fn: () => void, { merge = false } = {}) {
  const um = historyOf(song);
  if (!merge) um.stopCapturing();
  song.doc.transact(fn, COMMAND);
  if (!merge) um.stopCapturing();
}

/**
 * Жест із кількох правок (гумка протягом) — один крок undo, хоч би скільки
 * тривав: правки в ньому — `undoable(…, { merge: true })`. Повертає кінець жесту.
 */
export function undoGroup(song: Song): () => void {
  const um = historyOf(song);
  const timeout = um.captureTimeout;
  um.stopCapturing();
  um.captureTimeout = Infinity;
  let open = true;
  return () => {
    if (!open) return;
    open = false;
    um.captureTimeout = timeout;
    um.stopCapturing();
  };
}

/**
 * Y.UndoManager зрідка падає, відновлюючи видалені вкладені типи (вада Yjs,
 * `adrs.md` пісні). Тоді історія скидається, а пісня живе далі.
 */
function safely(song: Song, step: (um: Y.UndoManager) => unknown) {
  const um = historyOf(song);
  try {
    step(um);
  } catch (error) {
    console.error("history: undo/redo впав усередині Yjs — історію скинуто", error);
    um.clear();
  }
}

/** Скасувати останню власну правку. */
export const undo = (song: Song) => safely(song, (um) => um.undo());
/** Повернути скасоване. */
export const redo = (song: Song) => safely(song, (um) => um.redo());
