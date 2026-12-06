/**
 * Задуми динаміки в смузі — спільне для показу (`PlanLane`) і правки
 * (`usePlanEdit`): геометрія рядка, ключ шару в DOM.
 */
import type { PointerEvent } from "react";
import { barSizes, lineLength, lineTicks, scaleOf, type DynamicsLayer, type DynamicsStepKey, type Line, type PlanAt, type PlanView } from "../../model";
import { BAR_PX, STEP_PX } from "../elements/stepGeometry";

/** Висота ряду задумів: блок — на чотири рядки тексту коментаря. */
export const PLAN_ROW_PX = 70;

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

/** Правка задумів у горизонтальному редакторі — що смузі потрібно від `usePlanEdit`. */
export type PlanEdit = {
  me: string;
  editing: string | null;
  /** Задум, межі якого зараз тягнуть чи який переносять (`moving`), — показ до запису. */
  preview: { id: string; start: PlanAt; end: PlanAt; moving?: boolean } | null;
  create: (e: PointerEvent<HTMLElement>, ln: number, layer: DynamicsLayer) => void;
  grab: (e: PointerEvent<HTMLElement>, view: PlanView, edge: "start" | "end") => void;
  /** Перенести задум цілим (`SONG-121`): мишею — протяг, пальцем — затримати й повести. */
  move: (e: PointerEvent<HTMLElement>, view: PlanView) => void;
  open: (id: string) => void;
  close: (view: PlanView) => void;
  remove: (view: PlanView) => void;
  setColor: (view: PlanView, color: DynamicsStepKey | null) => void;
};
