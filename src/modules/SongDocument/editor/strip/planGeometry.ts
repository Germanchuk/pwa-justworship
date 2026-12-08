/**
 * Задуми динаміки в смузі — спільне для показу (`PlanLane`) і правки
 * (`usePlanEdit`): геометрія рядка, ключ шару в DOM.
 */
import type { PointerEvent } from "react";
import { barSizes, lineLength, lineTicks, scaleOf, type DynamicsLayer, type DynamicsStepKey, type Line, type PlanAt, type PlanView } from "../../model";
import { BAR_PX, STEP_PX } from "../elements/stepGeometry";

/** Висота ряду задумів: блок — на три рядки тексту коментаря. */
export const PLAN_ROW_PX = 70;

/** id показаного місця нового задуму серед задумів смуги — не задум документа. */
export const GHOST_ID = "ghost";
/** Показане місце нового задуму (`PlanEdit.ghost`) — як задум, щоб смуга малювала його тими ж шматками крізь рядки. */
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
 * риска `BAR_PX` і комірки масштабу показу по `STEP_PX`.
 */
export function planGeometry(line: Line, timeSignature: string, zoom: number | undefined) {
  const hits = scaleOf("tab", timeSignature, zoom);
  const sizes = barSizes(lineLength(line, timeSignature), timeSignature, hits);
  const barW = BAR_PX + hits.cells * STEP_PX;
  const length = lineTicks(line, timeSignature);
  const width = sizes.reduce((w, s) => w + BAR_PX + s * STEP_PX, 0);
  /**
   * X тіку. Рівно на межі такту (і на початку рядка) — на самій рисці, а не
   * після неї: задуми впритул лягають впритул, без проміжку на риску
   * (Герман 2026-12-06: «чітко по таймлайну»).
   */
  const xOf = (tick: number) => {
    const cell = tick / hits.tick;
    const bar = Math.floor(cell / hits.cells);
    const within = cell - bar * hits.cells;
    return within === 0 ? bar * barW : bar * barW + BAR_PX + within * STEP_PX;
  };
  /** Тік під `x`, у межах рядка. */
  const tickAt = (x: number) => {
    const bar = Math.min(Math.max(Math.floor(x / barW), 0), sizes.length - 1);
    const within = Math.min(Math.max((x - bar * barW - BAR_PX) / STEP_PX, 0), sizes[bar]);
    return Math.min(Math.max((bar * hits.cells + within) * hits.tick, 0), length);
  };
  return { width, length, xOf, tickAt };
}

/** Шматок задуму в рядку: `from…to` — тіки рядка; `first` / `last` — тут на екрані його початок / кінець. */
export type PlanPiece = { view: PlanView; from: number; to: number; first: boolean; last: boolean; moving: boolean };

/**
 * Шматки задумів доріжки в рядку `ln` (довжиною `length` тіків). `views` — уже
 * з показом до запису; `shown` — перший і останній рядки, де задум видно.
 * Один ряд (`SONG-105`): задуми не налазять; налізли (двоє одночасно) — новіший зверху, як на смужці.
 */
export function planPieces(views: readonly (PlanView & { moving?: boolean })[], ln: number, length: number, shown: (view: PlanView) => { first: number; last: number }): PlanPiece[] {
  const pieces = views.flatMap((view) => {
    if (ln < view.start.ln || ln > view.end.ln) return [];
    const from = view.start.ln === ln ? view.start.tick : 0;
    const to = view.end.ln === ln ? view.end.tick : length;
    if (to <= from) return [];
    const { first, last } = shown(view);
    return [{ view, from, to, first: ln === first, last: ln === last, moving: !!view.moving }];
  });
  return pieces.sort((a, b) => a.view.plan.t - b.view.plan.t);
}

/** Відбиток шматків — усе, що з них видно й що беруть дії (межі всього задуму теж: за них тягнуть). */
export const piecesKey = (pieces: readonly PlanPiece[]) =>
  pieces
    .map(({ view: { plan, start, end }, from, to, first, last, moving }) =>
      [plan.id, plan.t, plan.color, plan.body, plan.layer, start.ln, start.tick, end.ln, end.tick, from, to, first, last, moving].join("\u0001"),
    )
    .join("\u0002");

/** Правка задумів у горизонтальному редакторі — що смузі потрібно від `usePlanEdit`. */
export type PlanEdit = {
  me: string;
  /** Виділений задум — з ручками на краях (`SONG-122`). */
  selected: string | null;
  editing: string | null;
  /** Задум, межі якого зараз тягнуть чи який переносять (`moving`), — показ до запису. */
  preview: { id: string; start: PlanAt; end: PlanAt; moving?: boolean } | null;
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
