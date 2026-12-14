/**
 * Доріжки задумів (`SONG-100`): загальна, по одній на учасника — і довільні,
 * які додали в пісню (Герман 2026-12-09, `SONG-128`): «Вокалісти» — задуми,
 * що стосуються всіх трьох вокалістів.
 *
 *   planLanes: Y.Map (верхній рівень документа)  id → { name, author, t, removed? }
 *
 * id доданої доріжки генерований (`g-…`), а не з назви: назва — лише підпис,
 * її перейменовують. id — це шар її задумів (`Plan.layer`), як нік — шар
 * доріжки учасника. Запис незмінний (правка — новий запис під тим самим
 * ключем), як і задуми. Прибрана доріжка лишає задуми в документі — її можна
 * повернути.
 *
 * Порядок доріжок задумів — особистий (`SONG-129`): `planOrder` у `personal.ts`.
 */
import * as Y from "yjs";
import { planLayers, type DynamicsLayer } from "./dynamics";
import { readPlanOrder } from "./personal";

type PlanLaneRecord = { name: string; author: string; t: number; removed?: boolean };
export type PlanLaneDef = { id: string; name: string; author: string; t: number; removed: boolean };

const planLanesMap = (doc: Y.Doc) => doc.getMap<PlanLaneRecord>("planLanes");

/** Додані доріжки задумів, і прибрані теж, — у порядку додавання. */
export function readPlanLanes(doc: Y.Doc): PlanLaneDef[] {
  const out: PlanLaneDef[] = [];
  planLanesMap(doc).forEach((rec, id) => {
    if (!rec || typeof rec !== "object") return;
    out.push({ id, name: typeof rec.name === "string" ? rec.name : "", author: rec.author ?? "", t: rec.t ?? 0, removed: rec.removed === true });
  });
  return out.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Шар `layer` — додана доріжка (і прибрана теж), а не учасник. */
export const isAddedPlanLane = (doc: Y.Doc, layer: DynamicsLayer) => layer !== null && planLanesMap(doc).has(layer);

const newId = () => `g-${Math.random().toString(36).slice(2, 10)}`;

/** Додати доріжку задумів з назвою `name`. Повертає її id. */
export function addPlanLane(doc: Y.Doc, name: string, author: string): string {
  const id = newId();
  planLanesMap(doc).set(id, { name: name.trim(), author, t: Date.now() });
  return id;
}

function patch(doc: Y.Doc, id: string, change: Partial<PlanLaneRecord>) {
  const rec = planLanesMap(doc).get(id);
  if (!rec) throw new Error(`planLanes: доріжки ${id} немає`);
  const next = { ...rec, ...change };
  if (!next.removed) delete next.removed;
  planLanesMap(doc).set(id, next);
}

export const renamePlanLane = (doc: Y.Doc, id: string, name: string) => patch(doc, id, { name: name.trim() });
/** Прибрати додану доріжку: задуми на ній лишаються, її можна повернути. */
export const removePlanLane = (doc: Y.Doc, id: string) => patch(doc, id, { removed: true });
export const restorePlanLane = (doc: Y.Doc, id: string) => patch(doc, id, { removed: false });

/** Підпис доріжки задумів: «Загальна», назва доданої чи нік учасника. */
/** Підпис доріжки задумів; особиста — ім'я людини за ключем (`nameOf`, `ACC-23`). */
export function planLaneName(doc: Y.Doc, layer: DynamicsLayer, nameOf: (key: string) => string = (key) => key): string {
  if (layer === null) return "Загальна";
  return planLanesMap(doc).get(layer)?.name || nameOf(layer);
}

/** Ключ доріжки задумів у списках (`planOrder`, `hiddenLanes` через `dynLaneId`): загальна — `*`. */
export const layerKey = (layer: DynamicsLayer) => layer ?? "*";

/**
 * Доріжки задумів пісні очима `me` згори донизу (`SONG-100`, `SONG-129`).
 * Без особистого порядку: загальна, моя, додані (у порядку додавання), далі
 * решта учасників за абеткою — поточні (`members`) і ті, хто вже щось лишив у
 * пісні. Особистий порядок ставить свої доріжки першими, у своєму порядку;
 * доріжки, яких у ньому ще немає (додали після), — за ними, як без порядку.
 */
export function dynamicsLanes(doc: Y.Doc, me: string | null, members: readonly string[]): DynamicsLayer[] {
  const added = readPlanLanes(doc);
  const addedIds = new Set(added.map((l) => l.id));
  const names = new Set<string>(members);
  planLayers(doc).forEach((layer) => layer && !addedIds.has(layer) && names.add(layer));
  const others = [...names].filter((n) => n !== me && !addedIds.has(n)).sort((a, b) => a.localeCompare(b, "uk"));
  const base: DynamicsLayer[] = [null, ...(me ? [me] : []), ...added.filter((l) => !l.removed).map((l) => l.id), ...others];
  const order = me ? readPlanOrder(doc, me) : [];
  if (!order.length) return base;
  const rank = (layer: DynamicsLayer, i: number) => {
    const at = order.indexOf(layerKey(layer));
    return at < 0 ? order.length + i : at;
  };
  return base.map((layer, i) => ({ layer, r: rank(layer, i) })).sort((a, b) => a.r - b.r).map((x) => x.layer);
}
