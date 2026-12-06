/**
 * Правка задумів динаміки в горизонтальному редакторі (`SONG-106`…`SONG-110`,
 * `SONG-120`) — на ПК мишею, лежачи пальцем (новий задум пальцем — лише тап:
 * протяг по доріжці гортає смугу):
 *
 *  - клік по порожньому місцю доріжки — новий задум на такт від долі під
 *    курсором (через кінець рядка — у наступний), одразу з полем коментаря;
 *    задум без кольору й тексту зникає, щойно з поля вийшли;
 *  - протяг краю — межа задуму, по долях, і в інший рядок теж: поки тягнуть —
 *    показ, у пісню пишеться, коли відпустили;
 *  - клік по тексту — коментар і колір (кроки динаміки під полем); хрестик —
 *    видалити.
 *
 * Дозволів немає, як і в приміток (`NOTE-24`): будь-хто править будь-чий задум
 * на будь-якій доріжці.
 */
import { useEffect, useRef, useState } from "react";
import { beatTicks, before, clampSpan, layout, movePlan, moveTarget, placeAt, placePlan, plansMap, readMeta, removePlan, resizePlan, songTick, updatePlan, type PlanAt, type Song } from "../../model";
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

const samePlace = (a: PlanAt, b: PlanAt) => a.ln === b.ln && a.tick === b.tick;

export function usePlanEdit({ song, me, zoom, on }: { song: Song; me: string | null; zoom: number | undefined; on: boolean }): PlanEdit | undefined {
  const [editing, setEditing] = useState<string | null>(null);
  const [preview, setPreviewState] = useState<PlanEdit["preview"]>(null);
  /**
   * Показ до запису — лише коли межі справді зсунулись: миша рухається частіше,
   * ніж межа переходить на іншу долю, а кожен новий показ перемальовує смугу.
   */
  const setPreview = (next: PlanEdit["preview"]) =>
    setPreviewState((cur) => (cur && next && cur.id === next.id && cur.moving === next.moving && samePlace(cur.start, next.start) && samePlace(cur.end, next.end) ? cur : next));
  const drag = useRef<(() => void) | null>(null);
  /** Коли закінчилось перенесення: клік, що браузер шле слідом, — не «відкрити задум». */
  const movedAt = useRef(0);
  useEffect(() => () => drag.current?.(), []);
  /**
   * Дії — сталими функціями, що кличуть свіжі (з останнього перемальовування):
   * так ряди задумів смуги (`PlanRow`, memo) не перемальовуються лише через нові дії.
   */
  const latest = useRef<PlanActions | null>(null);
  const [actions] = useState<PlanActions>(() => ({
    create: (...a) => latest.current?.create(...a),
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
  /** Місце під точкою екрана в ряду задумів `row`, по долях. */
  const placeIn = (row: HTMLElement, x: number): PlanAt => {
    const ln = Number(row.dataset.ln);
    const g = planGeometry(layout(song)[ln].line, ts(), zoom);
    const beat = beatTicks(ts());
    const tick = Math.round(g.tickAt(x - row.getBoundingClientRect().left) / beat) * beat;
    return { ln, tick: Math.min(Math.max(0, tick), g.length) };
  };
  /** Задум без кольору й тексту — порожній: зникає, щойно з нього вийшли (`SONG-107`). */
  const dropIfEmpty = (id: string) => {
    const plan = plansMap(song.doc).get(id);
    if (plan && plan.color === null && !plan.body.trim()) song.doc.transact(() => removePlan(song.doc, id));
  };

  latest.current = {
    create(e, ln, layer) {
      if (e.button !== 0) return;
      // Інакше клік забере фокус у щойно відкритого поля нового задуму, і той, порожній, одразу зникне.
      // Пальцем це ж не дає браузеру слати мишачі події після дотику; гортати не заважає.
      e.preventDefault();
      const row = e.currentTarget;
      const { clientX: x, clientY: y } = e;
      const place = () => {
        // Поле попереднього задуму фокус тоді не втратить — закрити його тут.
        if (editing) dropIfEmpty(editing);
        const beat = beatTicks(ts());
        const at = placeIn(row, x);
        const length = planGeometry(layout(song)[ln].line, ts(), zoom).length;
        // Клік у самому кінці рядка — задум усе одно починається в ньому.
        const start = { ln, tick: at.tick >= length ? Math.max(0, length - beat) : at.tick };
        // Один момент доріжки — один задум (`SONG-105`): у зайнятому місці не ставиться, до наступного — впритул.
        let id: string | null = null;
        song.doc.transact(() => (id = placePlan(song, layer, start, me)));
        if (id) setEditing(id);
      };
      if (e.pointerType === "mouse") return place();
      // Пальцем — лише тап: відпустили там само, і браузер не забрав дотик під прокрутку (`pointercancel`).
      const done = () => {
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", done);
      };
      const up = (ev: PointerEvent) => {
        done();
        if (Math.hypot(ev.clientX - x, ev.clientY - y) < TAP_SLOP) place();
      };
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", done);
    },
    grab(e, view, edge) {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const beat = beatTicks(ts());
      const key = layerKey(view.plan.layer);
      let span = { start: view.start, end: view.end };
      const move = (ev: PointerEvent) => {
        const row = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-plan-row]");
        if (!row || row.dataset.layer !== key) return;
        const at = placeIn(row, ev.clientX);
        if (edge === "start") {
          // Початок не заходить за кінець: лишається щонайменше доля.
          const start = before(at, span.end) && !(at.ln === span.end.ln && span.end.tick - at.tick < beat) ? at : { ln: span.end.ln, tick: Math.max(0, span.end.tick - beat) };
          span = { ...span, start };
        } else {
          const end = before(span.start, at) && !(at.ln === span.start.ln && at.tick - span.start.tick < beat) ? at : { ln: span.start.ln, tick: span.start.tick + beat };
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
        if (span.start !== view.start || span.end !== view.end) song.doc.transact(() => resizePlan(song, view.plan.id, span.start, span.end));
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
      const row = e.currentTarget.closest<HTMLElement>("[data-plan-row]");
      if (!row) return;
      const { id } = view.plan;
      const key = layerKey(view.plan.layer);
      const beat = beatTicks(ts());
      // Від початку задуму до місця під курсором — так задум їде «за те місце, за яке взяли».
      const offset = songTick(song, placeIn(row, e.clientX)) - songTick(song, view.start);
      const x0 = e.clientX, y0 = e.clientY;
      let to: PlanAt | null = null;
      const carry = (x: number, y: number) => {
        const under = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-plan-row]");
        if (!under || under.dataset.layer !== key) return;
        const lines = layout(song);
        const s = placeAt(song, Math.max(0, songTick(song, placeIn(under, x), lines) - offset), lines);
        // Початок — на долю свого рядка; далі — впритул до сусідніх задумів і кінця пісні (`moveTarget`).
        const len = planGeometry(lines[s.ln].line, ts(), zoom).length;
        to = { ln: s.ln, tick: Math.min(len, Math.round(s.tick / beat) * beat) };
        const target = moveTarget(song, id, to, lines);
        if (target) setPreview({ id, ...target, moving: true });
      };
      const finish = (commit: boolean) => {
        stop();
        if (commit && to) {
          const at = to;
          song.doc.transact(() => movePlan(song, id, at));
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
    open: (id) => void (Date.now() - movedAt.current > 400 && setEditing(id)),
    close(view) {
      setEditing((cur) => (cur === view.plan.id ? null : cur));
      dropIfEmpty(view.plan.id);
    },
    remove: (view) => song.doc.transact(() => removePlan(song.doc, view.plan.id)),
    setColor: (view, color) => song.doc.transact(() => updatePlan(song.doc, view.plan.id, { color })),
  };
  return { me, editing, preview, actions };
}
