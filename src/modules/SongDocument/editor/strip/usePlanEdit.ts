/**
 * Правка задумів динаміки в горизонтальному редакторі (`SONG-106`…`SONG-110`,
 * `SONG-120`) — на ПК мишею, лежачи пальцем (новий задум пальцем — лише тап:
 * протяг по доріжці гортає смугу):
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
 *    курсором уявно, а куди ляже — вирішується, коли відпустили (`moveTarget`):
 *    на вільне місце, місцями з задумом тієї самої тривалості, або назад.
 *
 * Дозволів немає, як і в приміток (`NOTE-24`): будь-хто править будь-чий задум
 * на будь-якій доріжці.
 */
import { useEffect, useRef, useState } from "react";
import { advance, before, clampSpan, layout, movePlan, moveTarget, newPlanTarget, placeAt, placePlan, plansMap, readMeta, removePlan, resizePlan, scaleOf, songTick, undoable, updatePlan, type PlanAt, type Song } from "../../model";
import { layerKey, planGeometry, type PlanActions, type PlanEdit } from "./planGeometry";
import { LONG_PRESS_MS } from "./useStripSteps";

/** Наскільки палець може зсунутись, щоб це ще був тап, px. */
const TAP_SLOP = 10;
/** Наскільки зсунути мишу, щоб клік по задуму став перенесенням, px. */
const DRAG_SLOP = 4;

/**
 * Прокрутку смуги на час перенесення пальцем заморожуємо самим `overflow`
 * (як у `useStripSteps`): прокрутні предки ряду — до сторінки. Повертає «розморозити».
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
      cur && next && cur.id === next.id && cur.moving === next.moving && cur.swap === next.swap && samePlace(cur.start, next.start) && samePlace(cur.end, next.end) ? cur : next,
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
    setColor: (...a) => latest.current?.setColor(...a),
  }));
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
   * Не крок undo: ставили й покинули — в історії нічого, а undo тексту, який
   * стерли до порожнього, повертає задум із ним.
   */
  const dropIfEmpty = (id: string) => {
    const plan = plansMap(song.doc).get(id);
    if (plan && plan.color === null && !plan.body.trim()) remove(id, false);
  };
  const remove = (id: string, own = true) => {
    if (own) undoable(song, () => removePlan(song.doc, id));
    else song.doc.transact(() => removePlan(song.doc, id));
    setSelected((cur) => (cur === id ? null : cur));
  };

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
        // Один момент доріжки — один задум (`SONG-105`): у зайнятому місці — нічого, до наступного — впритул.
        const target = newPlanTarget(song, layer, start);
        setGhost(target && { layer, ...target });
      });
    },
    add(e) {
      if (e.button !== 0 || !ghost) return;
      // Інакше клік забере фокус у щойно відкритого поля нового задуму, і той, порожній, одразу зникне.
      e.preventDefault();
      e.stopPropagation();
      const { layer, start } = ghost;
      onTap(e, () => {
        setGhost(null);
        let id: string | null = null;
        // Місце могли зайняти, поки показували, — тоді нічого.
        undoable(song, () => (id = placePlan(song, layer, start, me)));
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
        // Не далі за сусідні задуми доріжки (`SONG-105`).
        span = clampSpan(song, view.plan.id, span.start, span.end);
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
        if (span.start !== view.start || span.end !== view.end) undoable(song, () => resizePlan(song, view.plan.id, span.start, span.end));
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
      const length = songTick(song, view.end) - songTick(song, view.start);
      const x0 = e.clientX, y0 = e.clientY;
      /** Де відпустять: початок задуму й місце під курсором. */
      let drop: { start: PlanAt; at: PlanAt } | null = null;
      // Задум їде за курсором уявно — крізь сусідів і над ними; справжнє місце — коли відпустили (`moveTarget`).
      const carry = (x: number, y: number) => {
        const under = rowAt(x, y, key);
        if (!under) return;
        const lines = layout(song);
        const at = placeIn(under, x);
        const s = placeAt(song, Math.max(0, songTick(song, at, lines) - offset), lines);
        // Початок — на комірку сітки свого рядка.
        const g = geo(s.ln);
        const start = { ln: s.ln, tick: Math.min(g.length, Math.round(s.tick / g.snap) * g.snap) };
        drop = { start, at };
        // Над задумом тієї самої тривалості — підсвітити, з ким поміняється місцями.
        const swap = moveTarget(song, id, start, at, lines)?.swap ?? null;
        setPreview({ id, start, end: advance(song, start, length, lines), moving: true, swap });
      };
      const finish = (commit: boolean) => {
        stop();
        if (commit && drop) {
          const { start, at } = drop;
          undoable(song, () => movePlan(song, id, start, at));
        }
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
    remove: (view) => remove(view.plan.id),
    setColor: (view, color) => undoable(song, () => updatePlan(song.doc, view.plan.id, { color })),
  };
  return { me, selected, editing, preview, ghost, actions };
}
