/**
 * Задуми динаміки в смузі — спільне для показу (`PlanLane`) і правки
 * (`usePlanEdit`): геометрія рядка, місце задуму на сітці, ключ шару в DOM.
 */
import type { PointerEvent } from "react";
import { barSizes, cellAt, lineLength, lineTicks, scaleOf, type DynamicsLayer, type DynamicsStepKey, type Line, type PlanAt, type PlanView } from "../../model";
import { BAR_PX } from "../elements/stepGeometry";

/** Висота ряду задумів: блок — на три рядки тексту коментаря. */
export const PLAN_ROW_PX = 70;

/** id показаного місця нового задуму серед задумів смуги — не задум документа. */
export const GHOST_ID = "ghost";
/** Показане місце нового задуму (`PlanEdit.ghost`) — як задум, щоб смуга малювала його так само крізь рядки. */
export function ghostView(ghost: NonNullable<PlanEdit["ghost"]>): PlanView {
  const edge = { line: { client: 0, clock: 0 }, tick: 0 };
  return { plan: { id: GHOST_ID, layer: ghost.layer, color: null, body: "", author: "", t: 0, start: edge, end: edge }, start: ghost.start, end: ghost.end };
}

/** Шар у DOM (`data-layer`): загальна доріжка — «*», учасника — його нік. */
export const layerKey = (layer: DynamicsLayer) => layer ?? "*";
/** id доріжки динаміки серед схованих (`hiddenLanes`, `DISP-5`). */
export const dynLaneId = (layer: DynamicsLayer) => `dyn:${layerKey(layer)}`;

/**
 * Геометрія рядка для задумів — та сама, що в таймлайну (`Strip`): такт —
 * риска `BAR_PX` і комірки сітки показу по `stepPx` (розмір кроку, `stepSize`).
 * `snap` — тіків у комірці: до неї прилипають межі задумів.
 */
export function planGeometry(line: Line, timeSignature: string, zoom: number | undefined, stepPx: number) {
  const hits = scaleOf("tab", timeSignature, zoom);
  const sizes = barSizes(lineLength(line, timeSignature), timeSignature, hits);
  const barW = BAR_PX + hits.cells * stepPx;
  const length = lineTicks(line, timeSignature);
  const width = sizes.reduce((w, s) => w + BAR_PX + s * stepPx, 0);
  /**
   * X тіку. Рівно на межі такту (і на початку рядка) — на самій рисці, а не
   * після неї: задуми впритул лягають впритул, без проміжку на риску
   * (Герман 2026-12-06: «чітко по таймлайну»).
   */
  const xOf = (tick: number) => {
    const cell = cellAt(hits, tick); // такт — `hits.ticks`, а не `cells` повних комірок: остання буває неповна (3/4 на 1/2)
    const bar = Math.floor(cell / hits.cells);
    const within = cell - bar * hits.cells;
    return within === 0 ? bar * barW : bar * barW + BAR_PX + within * stepPx;
  };
  /** Тік під `x`, у межах рядка. */
  const tickAt = (x: number) => {
    const bar = Math.min(Math.max(Math.floor(x / barW), 0), sizes.length - 1);
    const within = Math.min(Math.max((x - bar * barW - BAR_PX) / stepPx, 0), sizes[bar]);
    return Math.min(Math.max(bar * hits.ticks + Math.min(within * hits.tick, hits.ticks), 0), length);
  };
  return { width, length, snap: hits.tick, xOf, tickAt };
}

/**
 * Де задум на сітці смуги — один елемент крізь рядки (Герман 2026-12-08):
 * колонки `a…b` (індекси колонок смуги) — перший і останній рядки, де його
 * видно; `xs` — початок у колонці `a`, `xe` — кінець у колонці `b`.
 */
export type PlanSpan = { a: number; b: number; xs: number; xe: number };

/** Відбиток задуму на смузі — усе, що з нього видно й що беруть дії (межі теж: за них тягнуть). */
export const planKey = ({ plan, start, end }: PlanView, span: PlanSpan, moving: boolean, swapping: boolean) =>
  [plan.id, plan.t, plan.color, plan.body, plan.layer, start.ln, start.tick, end.ln, end.tick, span.a, span.b, span.xs, span.xe, moving, swapping].join("\u0001");

/** Правка задумів у горизонтальному редакторі — що смузі потрібно від `usePlanEdit`. */
export type PlanEdit = {
  me: string;
  /** Виділений задум — з ручками на краях (`SONG-122`). */
  selected: string | null;
  editing: string | null;
  /**
   * Задум, межі якого зараз тягнуть чи який переносять (`moving`), — показ до запису.
   * `swap` — задум під курсором, з яким перенесений поміняється місцями, якщо відпустити.
   */
  preview: { id: string; start: PlanAt; end: PlanAt; moving?: boolean; swap?: string | null } | null;
  /** Де ляже новий задум — показ після першого кліку по порожньому (`SONG-107`). */
  ghost: { layer: DynamicsLayer; start: PlanAt; end: PlanAt } | null;
  /** Сталі між перемальовуваннями. */
  actions: PlanActions;
};

export type PlanActions = {
  /** Клік по порожньому місцю доріжки — показати, де ляже новий задум (`ghost`). */
  create: (e: PointerEvent<HTMLElement>, ln: number, layer: DynamicsLayer) => void;
  /** Клік по показаному місцю — поставити там задум. */
  add: (e: PointerEvent<HTMLElement>) => void;
  grab: (e: PointerEvent<HTMLElement>, view: PlanView, edge: "start" | "end") => void;
  /** Перенести задум цілим (`SONG-121`): мишею — протяг, пальцем — затримати й повести. */
  move: (e: PointerEvent<HTMLElement>, view: PlanView) => void;
  /** Клік по блоку: невиділений — виділити, виділений — коментар і колір (`SONG-122`, `SONG-109`). */
  open: (id: string) => void;
  close: (view: PlanView) => void;
  remove: (view: PlanView) => void;
  setColor: (view: PlanView, color: DynamicsStepKey | null) => void;
};
