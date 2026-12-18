/**
 * Правка блоків на доріжках смуги в горизонтальному редакторі (`SONG-106`…`SONG-110`,
 * `SONG-120`) — на ПК мишею, лежачи пальцем (новий блок пальцем — лише тап:
 * протяг по доріжці гортає смугу). Блок загальної доріжки — задум динаміки,
 * блок на доріжці учасника — примітка йому (ADR-0022); поводяться однаково:
 *
 *  - клік по порожньому місцю доріжки показує, де ляже новий задум: такт від
 *    комірки сітки під курсором (через кінець рядка — у наступний); клік по цьому місцю
 *    ставить задум, одразу з полем коментаря; задум без кольору й тексту
 *    зникає, щойно з поля вийшли;
 *  - клік по блоку виділяє задум — на краях з'являються ручки (`SONG-122`);
 *    клік по виділеному — коментар і колір (кроки динаміки під полем);
 *    клік по порожньому знімає виділення; хрестик — видалити;
 *  - протяг ручки — межа задуму, по комірках сітки показу, і в інший рядок теж: поки тягнуть —
 *    показ, у пісню пишеться, коли відпустили;
 *  - протяг блоку (пальцем — затримати й повести) — перенесення: задум їде за
 *    курсором над усіма й лягає, де відпустили (`moveTarget`).
 *
 * Блоки доріжки можуть налазити: новий, протягнутий і перенесений — поверх
 * сусідів, а видно новіший (`SONG-105`).
 *
 * Примітка: новий блок на доріжці Васі — примітка від мене лише Васі; межі,
 * поставлені тут, — її час, головний, а позначку в тексті переписано з нього
 * (`notes/time.ts`). Нова, що лишилась без тексту, зникає, як порожній задум.
 * Хрестик прибирає лише адресата цієї доріжки (`NOTE-25`); на іншу доріжку
 * блок не перетягують — адресатів міняють галочками в полі.
 *
 * Дозволів немає, як і в приміток (`NOTE-24`): будь-хто править будь-який блок
 * на будь-якій доріжці.
 */
import { useEffect, useRef, useState } from "react";
import {
  addNoteSpan,
  before,
  findNote,
  layout,
  movePlan,
  moveTarget,
  newPlanTarget,
  placeAt,
  placePlan,
  plansMap,
  readMeta,
  removeNote,
  removePlan,
  scaleOf,
  setNoteSpan,
  setPlanSpan,
  songTick,
  undoable,
  updateNote,
  updatePlan,
  type PlanAt,
  type Song,
} from "../../model";
import { DEFAULT_COMMENT_COLOR } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/colors";
import { newId } from "../notes/NotesTools";
import { layerKey, noteBlockId, planGeometry, type LaneBlock, type PlanActions, type PlanEdit } from "./planGeometry";

/** Затримка пальця, після якої блок береться переносити (`SONG-121`). */
const LONG_PRESS_MS = 450;

/** Наскільки палець може зсунутись, щоб це ще був тап, px. */
const TAP_SLOP = 10;
/** Наскільки зсунути мишу, щоб клік по задуму став перенесенням, px. */
const DRAG_SLOP = 4;

/**
 * Прокрутку смуги на час перенесення пальцем заморожуємо самим `overflow`:
 * прокрутні предки ряду — до сторінки. Повертає «розморозити».
 */
function freezeScroll(from: HTMLElement): () => void {
  const frozen: [HTMLElement, string][] = [];
  for (let n: HTMLElement | null = from; n && n !== document.body; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (!/auto|scroll/.test(cs.overflowX + cs.overflowY)) continue;
    frozen.push([n, n.style.overflow]);
    n.style.overflow = "hidden";
  }
  return () => frozen.forEach(([n, was]) => (n.style.overflow = was));
}

/**
 * Ряд задумів (тло доріжки в рядку, `PlanRow`) під точкою екрана на доріжці `layer`. Блоки задумів лежать над рядами
 * й крізь кілька рядків, тож шукаємо під ними, а не від блоку вгору.
 */
const rowAt = (x: number, y: number, layer: string) =>
  document.elementsFromPoint(x, y).find((el): el is HTMLElement => el instanceof HTMLElement && el.dataset.planRow !== undefined && el.dataset.layer === layer);

const samePlace = (a: PlanAt, b: PlanAt) => a.ln === b.ln && a.tick === b.tick;

/**
 * Мишею — одразу; пальцем — лише тап: відпустили там само, і браузер не забрав
 * дотик під прокрутку (`pointercancel`) — протяг по доріжці гортає смугу.
 */
function onTap(e: React.PointerEvent, fn: () => void) {
  if (e.pointerType === "mouse") return fn();
  const { clientX: x, clientY: y } = e;
  const done = () => {
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", done);
  };
  const up = (ev: PointerEvent) => {
    done();
    if (Math.hypot(ev.clientX - x, ev.clientY - y) < TAP_SLOP) fn();
  };
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", done);
}

export function usePlanEdit({ song, me, zoom, stepPx, on }: { song: Song; me: string | null; zoom: number | undefined; stepPx: number; on: boolean }): PlanEdit | undefined {
  const [editing, setEditing] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [ghost, setGhost] = useState<PlanEdit["ghost"]>(null);
  // Вийшли з правки — ні виділення, ні показаного місця до наступного входу.
  useEffect(() => {
    if (on) return;
    setSelected(null);
    setGhost(null);
  }, [on]);
  const [preview, setPreviewState] = useState<PlanEdit["preview"]>(null);
  /**
   * Показ до запису — лише коли межі справді зсунулись: миша рухається частіше,
   * ніж межа переходить на іншу долю, а кожен новий показ перемальовує смугу.
   */
  const setPreview = (next: PlanEdit["preview"]) =>
    setPreviewState((cur) =>
      cur && next && cur.id === next.id && cur.moving === next.moving && samePlace(cur.start, next.start) && samePlace(cur.end, next.end) ? cur : next,
    );
  const drag = useRef<(() => void) | null>(null);
  /** Коли закінчилось перенесення: клік, що браузер шле слідом, — не «відкрити задум». */
  const movedAt = useRef(0);
  useEffect(() => () => drag.current?.(), []);
  /**
   * Дії — сталими функціями, що кличуть свіжі (з останнього перемальовування):
   * так ряди й блоки задумів смуги (`PlanRow`, `PlanBlock`, memo) не перемальовуються лише через нові дії.
   */
  const latest = useRef<PlanActions | null>(null);
  const [actions] = useState<PlanActions>(() => ({
    create: (...a) => latest.current?.create(...a),
    add: (...a) => latest.current?.add(...a),
    grab: (...a) => latest.current?.grab(...a),
    move: (...a) => latest.current?.move(...a),
    open: (...a) => latest.current?.open(...a),
    close: (...a) => latest.current?.close(...a),
    remove: (...a) => latest.current?.remove(...a),
    setBody: (...a) => latest.current?.setBody(...a),
    setColor: (...a) => latest.current?.setColor(...a),
    setNote: (...a) => latest.current?.setNote(...a),
  }));
  /** Примітки, щойно поставлені в смузі (id блоку → id примітки): без тексту зникають, як порожній задум. */
  const fresh = useRef(new Map<string, string>());
  if (!on || !me) {
    latest.current = null;
    return undefined;
  }

  const ts = () => readMeta(song.doc).timeSignature;
  /** Геометрія рядка `ln` на смузі (`planGeometry`). */
  const geo = (ln: number) => planGeometry(layout(song)[ln].line, ts(), zoom, stepPx);
  /** Комірка сітки показу в тіках — до неї прилипають межі задумів (`SONG-108`, `SONG-121`). */
  const snap = () => scaleOf("tab", ts(), zoom).tick;
  /** Місце під точкою екрана в ряду задумів `row`, по комірках сітки. */
  const placeIn = (row: HTMLElement, x: number): PlanAt => {
    const ln = Number(row.dataset.ln);
    const g = geo(ln);
    const tick = Math.round(g.tickAt(x - row.getBoundingClientRect().left) / g.snap) * g.snap;
    return { ln, tick: Math.min(Math.max(0, tick), g.length) };
  };
  /**
   * Задум без кольору й тексту — порожній: зникає, щойно з нього вийшли (`SONG-107`).
   * Так само нова примітка без тексту (давня без тексту — підсвітка в аркуші, лишається).
   * Не крок undo: ставили й покинули — в історії нічого, а undo тексту, який
   * стерли до порожнього, повертає блок із ним.
   */
  const dropIfEmpty = (id: string) => {
    const noteId = fresh.current.get(id);
    if (noteId !== undefined) {
      fresh.current.delete(id);
      const found = findNote(song, noteId);
      if (found && !found.note.body.trim()) song.doc.transact(() => removeNote(found.holder, "words", found.note, found.note.visibleFor));
      setSelected((cur) => (cur === id ? null : cur));
      return;
    }
    const plan = plansMap(song.doc).get(id);
    if (plan && plan.color === null && !plan.body.trim()) removeBlock(id, false);
  };
  const removeBlock = (id: string, own = true) => {
    if (own) undoable(song, () => removePlan(song.doc, id));
    else song.doc.transact(() => removePlan(song.doc, id));
    setSelected((cur) => (cur === id ? null : cur));
  };
  /** Правка примітки блоку — за id, бо запис переїжджає між маркерами. */
  const withNote = (view: LaneBlock, fn: (found: NonNullable<ReturnType<typeof findNote>>) => void, opts?: { merge?: boolean }) => {
    const found = view.note && findNote(song, view.note.note.id);
    if (found) undoable(song, () => fn(found), opts);
  };
  /** Нові межі блоку: задуму — його межі; примітці — її час (головний). */
  const writeSpan = (view: LaneBlock, start: PlanAt, end: PlanAt) =>
    view.note
      ? withNote(view, ({ holder, note }) => setNoteSpan(song, holder, note.id, { start, end }))
      : undoable(song, () => setPlanSpan(song, view.plan.id, start, end));

  /** Закрити відкрите поле коментаря (фокус воно тоді не втратить: клік по смузі фокус не забирає). */
  const closeEditing = () => {
    if (!editing) return;
    dropIfEmpty(editing);
    setEditing(null);
  };

  latest.current = {
    create(e, ln, layer) {
      if (e.button !== 0) return;
      // Фокус лишається, де був (поле закриваємо самі); пальцем це ж не дає браузеру слати мишачі події після дотику.
      e.preventDefault();
      const row = e.currentTarget;
      const x = e.clientX;
      // Перший клік — лише місце, куди ляже задум (`SONG-107`); ставить його клік по цьому місцю (`add`).
      onTap(e, () => {
        closeEditing();
        setSelected(null);
        const at = placeIn(row, x);
        const { length, snap: cell } = geo(ln);
        // Клік у самому кінці рядка — задум усе одно починається в ньому.
        const start = { ln, tick: at.tick >= length ? Math.max(0, length - cell) : at.tick };
        const target = newPlanTarget(song, start);
        setGhost(target && { layer, ...target });
      });
    },
    add(e) {
      if (e.button !== 0 || !ghost) return;
      // Інакше клік забере фокус у щойно відкритого поля нового задуму, і той, порожній, одразу зникне.
      e.preventDefault();
      e.stopPropagation();
      const { layer, start, end } = ghost;
      onTap(e, () => {
        setGhost(null);
        let id: string | null = null;
        if (layer === null) undoable(song, () => (id = placePlan(song, start, me)));
        else {
          // Примітка від мене адресату доріжки (ADR-0022).
          const noteId = newId();
          undoable(song, () => addNoteSpan(song, { start, end }, { id: noteId, author: me, visibleFor: [layer], color: DEFAULT_COMMENT_COLOR, body: "", t: Date.now() }));
          id = noteBlockId(layer, noteId);
          fresh.current.set(id, noteId);
        }
        setSelected(id);
        if (id) setEditing(id);
      });
    },
    grab(e, view, edge) {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const cell = snap();
      const key = layerKey(view.plan.layer);
      let span = { start: view.start, end: view.end };
      const move = (ev: PointerEvent) => {
        const row = rowAt(ev.clientX, ev.clientY, key);
        if (!row) return;
        const at = placeIn(row, ev.clientX);
        if (edge === "start") {
          // Початок не заходить за кінець: лишається щонайменше комірка сітки.
          const start = before(at, span.end) && !(at.ln === span.end.ln && span.end.tick - at.tick < cell) ? at : { ln: span.end.ln, tick: Math.max(0, span.end.tick - cell) };
          span = { ...span, start };
        } else {
          const end = before(span.start, at) && !(at.ln === span.start.ln && at.tick - span.start.tick < cell) ? at : { ln: span.start.ln, tick: span.start.tick + cell };
          span = { ...span, end };
        }
        setPreview({ id: view.plan.id, ...span });
      };
      const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", stop);
        drag.current = null;
        setPreview(null);
      };
      const up = () => {
        if (span.start !== view.start || span.end !== view.end) writeSpan(view, span.start, span.end);
        stop();
      };
      drag.current?.();
      drag.current = stop;
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", stop);
    },
    move(e, view) {
      if (e.button !== 0) return;
      // Узялись за задум (клік чи протяг) — показане місце нового більше не потрібне.
      setGhost(null);
      const { id } = view.plan;
      const key = layerKey(view.plan.layer);
      const row = rowAt(e.clientX, e.clientY, key);
      if (!row) return;
      // Від початку задуму до місця під курсором — так задум їде «за те місце, за яке взяли».
      const offset = songTick(song, placeIn(row, e.clientX)) - songTick(song, view.start);
      const x0 = e.clientX, y0 = e.clientY;
      /** Де відпустять — початок задуму. */
      let drop: PlanAt | null = null;
      // Задум їде за курсором над сусідами; показ — там, де він ляже (`moveTarget`).
      const carry = (x: number, y: number) => {
        const under = rowAt(x, y, key);
        if (!under) return;
        const lines = layout(song);
        const at = placeIn(under, x);
        const s = placeAt(song, Math.max(0, songTick(song, at, lines) - offset), lines);
        // Початок — на комірку сітки свого рядка.
        const g = geo(s.ln);
        const start = { ln: s.ln, tick: Math.min(g.length, Math.round(s.tick / g.snap) * g.snap) };
        drop = start;
        setPreview({ id, ...moveTarget(song, view, start, lines), moving: true });
      };
      const finish = (commit: boolean) => {
        stop();
        const start = drop;
        if (!commit || !start) return;
        if (!view.note) return void undoable(song, () => movePlan(song, id, start));
        const to = moveTarget(song, view, start);
        writeSpan(view, to.start, to.end);
      };
      let stop = () => {};

      if (e.pointerType === "mouse") {
        let moving = false;
        const move = (ev: PointerEvent) => {
          if (!moving && Math.hypot(ev.clientX - x0, ev.clientY - y0) < DRAG_SLOP) return;
          moving = true;
          carry(ev.clientX, ev.clientY);
        };
        const up = () => {
          if (moving) movedAt.current = Date.now();
          finish(moving);
        };
        stop = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          window.removeEventListener("pointercancel", cancel);
          drag.current = null;
          setPreview(null);
        };
        const cancel = () => finish(false);
        drag.current?.();
        drag.current = stop;
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", cancel);
        return;
      }

      // Пальцем: протяг одразу — гортання смуги; затримався — задум «піднявся» і їде за пальцем.
      let active = false;
      let thaw = () => {};
      const timer = setTimeout(() => {
        active = true;
        thaw = freezeScroll(row);
        navigator.vibrate?.(10);
        carry(x0, y0);
      }, LONG_PRESS_MS);
      const touchMove = (ev: TouchEvent) => {
        const t = ev.touches[0];
        if (!t) return;
        if (!active) {
          if (Math.hypot(t.clientX - x0, t.clientY - y0) >= TAP_SLOP) finish(false);
          return;
        }
        ev.preventDefault();
        carry(t.clientX, t.clientY);
      };
      const touchEnd = () => {
        if (active) movedAt.current = Date.now();
        finish(active);
      };
      const touchCancel = () => finish(false);
      stop = () => {
        clearTimeout(timer);
        thaw();
        window.removeEventListener("touchmove", touchMove);
        window.removeEventListener("touchend", touchEnd);
        window.removeEventListener("touchcancel", touchCancel);
        drag.current = null;
        setPreview(null);
      };
      drag.current?.();
      drag.current = stop;
      window.addEventListener("touchmove", touchMove, { passive: false });
      window.addEventListener("touchend", touchEnd);
      window.addEventListener("touchcancel", touchCancel);
    },
    open(id) {
      if (Date.now() - movedAt.current <= 400) return;
      if (selected === id) setEditing(id);
      else setSelected(id);
    },
    close(view) {
      setEditing((cur) => (cur === view.plan.id ? null : cur));
      dropIfEmpty(view.plan.id);
    },
    remove(view) {
      if (!view.note) return removeBlock(view.plan.id);
      const nick = view.plan.layer!;
      fresh.current.delete(view.plan.id);
      withNote(view, ({ holder, note }) => removeNote(holder, "words", note, [nick]));
      setSelected((cur) => (cur === view.plan.id ? null : cur));
    },
    setBody(view, body) {
      if (view.note) withNote(view, ({ holder, note }) => updateNote(holder, "words", note.id, { body }), { merge: true });
      else undoable(song, () => updatePlan(song.doc, view.plan.id, { body }), { merge: true });
    },
    setColor: (view, color) => undoable(song, () => updatePlan(song.doc, view.plan.id, { color })),
    setNote: (view, patch) => withNote(view, ({ holder, note }) => updateNote(holder, "words", note.id, patch)),
  };
  return { me, selected, editing, preview, ghost, actions };
}
