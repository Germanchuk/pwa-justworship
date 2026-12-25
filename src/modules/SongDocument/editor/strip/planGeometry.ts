/**
 * Блоки на доріжках смуги під акордами й словами — спільне для показу
 * (`PlanLane`) і правки (`usePlanEdit`): геометрія рядка, місце блоку на
 * сітці, ключ доріжки в DOM. Блок — задум загальної доріжки чи примітка на
 * доріжці свого адресата (ADR-0022); поводяться однаково.
 */
import type { PointerEvent } from "react";
import { layerKey, lineBars, partAt, scaleOf, type DynamicsLayer, type DynamicsStepKey, type Line, type NoteView, type PlanAt, type PlanView } from "../../model";

/**
 * Блок на доріжці смуги. Задум — як є; примітка — задумом-двійником
 * (`noteBlock`): id — доріжка й примітка разом (та сама примітка на двох
 * доріжках — два блоки, кожен виділяється сам), текст і час — примітки, а
 * сама вона — у `note`.
 */
export type LaneBlock = PlanView & { note?: NoteView };

/** id блоку примітки `noteId` на доріжці адресата `nick`. */
export const noteBlockId = (nick: string, noteId: string) => `${nick}\u0002${noteId}`;

/** Примітка `n` блоком на доріжці адресата `nick` (час — `n.span`, є в `laneNotes`). */
export function noteBlock(n: NoteView, nick: string): LaneBlock {
  const { note } = n;
  const edge = { line: { client: 0, clock: 0 }, tick: 0 };
  return {
    plan: { id: noteBlockId(nick, note.id), layer: nick, color: null, body: note.body, author: note.author, t: note.t ?? 0, start: edge, end: edge },
    start: n.span!.start,
    end: n.span!.end,
    note: n,
  };
}

/** Висота ряду задумів: блок — на три рядки тексту коментаря. */
export const PLAN_ROW_PX = 70;

/** id показаного місця нового задуму серед задумів смуги — не задум документа. */
export const GHOST_ID = "ghost";
/**
 * Показане місце нового задуму (`PlanEdit.ghost`) — як задум, щоб смуга малювала його так само крізь рядки.
 * Новий задум буде найновішим, тож і контур — над усіма задумами доріжки (`SONG-105`).
 */
export function ghostView(ghost: NonNullable<PlanEdit["ghost"]>): PlanView {
  const edge = { line: { client: 0, clock: 0 }, tick: 0 };
  return { plan: { id: GHOST_ID, layer: ghost.layer, color: null, body: "", author: "", t: Infinity, start: edge, end: edge }, start: ghost.start, end: ghost.end };
}

/** Доріжка в DOM (`data-layer`): загальна — «*», учасника — його нік. */
export { layerKey };
/** id доріжки динаміки серед схованих (`hiddenLanes`, `DISP-5`). */
export const dynLaneId = (layer: DynamicsLayer) => `dyn:${layerKey(layer)}`;

/**
 * Геометрія рядка на смузі — одна для таймлайну, сітки, акордів і задумів
 * (`Strip`): час рівний, комірка сітки показу — `stepPx` (розмір кроку,
 * `stepSize`); риска такту власного місця не має — лежить на його початку.
 * `snap` — тіків у комірці: до неї прилипають межі задумів (`snapTo`).
 */
export function planGeometry(line: Line, timeSignature: string, zoom: number | undefined, stepPx: number) {
  const { tick: snap } = scaleOf("tab", timeSignature, zoom);
  const { ticks: length, parts } = lineBars(line, timeSignature);
  const px = stepPx / snap;
  /** X тіку: межа такту — на самій рисці (Герман 2026-12-06: «чітко по таймлайну»). */
  const xOf = (tick: number) => tick * px;
  /** Тік під `x`, у межах рядка. */
  const tickAt = (x: number) => Math.min(Math.max(x / px, 0), length);
  /** Найближча до `tick` межа комірки — від початку такту, а не рядка: рядок може початися посеред такту (`SONG-174`). */
  const snapTo = (tick: number) => {
    const part = partAt(parts, tick);
    if (!part) return 0;
    const inBar = part.from + tick - part.at;
    const near = [Math.round(inBar / snap) * snap, part.from, part.to]
      .filter((t) => t >= part.from && t <= part.to)
      .reduce((a, b) => (Math.abs(b - inBar) < Math.abs(a - inBar) ? b : a));
    return part.at + near - part.from;
  };
  return { width: xOf(length), length, parts, snap, xOf, tickAt, snapTo };
}

/**
 * Де задум на сітці смуги — один елемент крізь рядки (Герман 2026-12-08):
 * колонки `a…b` (індекси колонок смуги) — перший і останній рядки, де його
 * видно; `xs` — початок у колонці `a`, `xe` — кінець у колонці `b`; `null` —
 * колонка `b` покрита вся (мертва зона, `SONG-134`: її ширина — текст, не такти).
 */
export type PlanSpan = { a: number; b: number; xs: number; xe: number | null };

/** Відбиток блоку на смузі — усе, що з нього видно й що беруть дії (межі теж: за них тягнуть). */
export const planKey = ({ plan, start, end, note }: LaneBlock, span: PlanSpan, moving: boolean) =>
  [plan.id, plan.t, plan.color, plan.body, plan.layer, start.ln, start.tick, end.ln, end.tick, span.a, span.b, span.xs, span.xe, moving, note?.note.color, note?.note.visibleFor.join()].join("\u0001");

/** Правка блоків у горизонтальному редакторі — що смузі потрібно від `usePlanEdit`. */
export type PlanEdit = {
  me: string;
  /** Виділений блок (id блоку) — з ручками на краях (`SONG-122`). */
  selected: string | null;
  editing: string | null;
  /**
   * Блок, межі якого зараз тягнуть чи який переносять (`moving`), — показ до запису.
   */
  preview: { id: string; start: PlanAt; end: PlanAt; moving?: boolean } | null;
  /** Де ляже новий блок — показ після першого кліку по порожньому (`SONG-107`). */
  ghost: { layer: DynamicsLayer; start: PlanAt; end: PlanAt } | null;
  /** Сталі між перемальовуваннями. */
  actions: PlanActions;
};

export type PlanActions = {
  /** Клік по порожньому місцю доріжки — показати, де ляже новий блок (`ghost`). */
  create: (e: PointerEvent<HTMLElement>, ln: number, layer: DynamicsLayer) => void;
  /** Клік по показаному місцю — поставити там задум (загальна) чи примітку адресату доріжки. */
  add: (e: PointerEvent<HTMLElement>) => void;
  grab: (e: PointerEvent<HTMLElement>, view: LaneBlock, edge: "start" | "end") => void;
  /** Перенести блок цілим (`SONG-121`): мишею — протяг, пальцем — затримати й повести. */
  move: (e: PointerEvent<HTMLElement>, view: LaneBlock) => void;
  /** Клік по блоку: невиділений — виділити, виділений — текст і колір (`SONG-122`, `SONG-109`). */
  open: (id: string) => void;
  close: (view: LaneBlock) => void;
  /** Хрестик: задум — геть; примітка — зникає лише з цієї доріжки (`NOTE-25`). */
  remove: (view: LaneBlock) => void;
  setBody: (view: LaneBlock, body: string) => void;
  /** Крок динаміки задуму. */
  setColor: (view: LaneBlock, color: DynamicsStepKey | null) => void;
  /** Колір і адресати примітки. */
  setNote: (view: LaneBlock, patch: { color?: string; visibleFor?: string[] }) => void;
};
