/**
 * Динаміка — задуми на доріжках динаміки (Герман 2026-12-05, зміна
 * `plan-lane`). Задум — проміжок часу пісні з кольором динаміки й
 * необов'язковим текстом: просто профарбоване — задум без тексту; написане —
 * коментар до цього місця.
 *
 * Задуми — лише на **загальній** доріжці (`layer: null`). До 2026-12-15 були ще
 * доріжки учасників (`layer: нік`) і додані (`g-…`); тепер доріжки учасників —
 * це примітки адресатів (`notes/time.ts`, ADR-0022), а задуми з `layer ≠ null`
 * не читаються (у PROD їх стирає разовий скрипт). Горизонтально (ПК, лежачи) —
 * ряд задумів; вертикально — смужка ліворуч рядків.
 *
 *   plans: Y.Map (верхній рівень документа)  id → Plan
 *   Plan = { id, layer, color, body, author, t, start, end }
 *   start/end = { line: id елемента Yjs маркера рядка, tick }
 *
 * - Межі — рядок і тік від його початку (`TICKS`, як позначки на кроках):
 *   масштаб показу їх не зсуває. Тік `LINE_END` — «до кінця рядка», хоч би
 *   якої довжини рядок став.
 * - Рядок — через маркер (ADR-0007: маркер — ідентичність рядка). Undo
 *   видалення рядка відновлює маркер новим елементом — тому id читається
 *   через ланцюжок `redone`. Видалений рядок межі — місце, де він був
 *   (`SONG-113`): задум без нього коротшає, а без усіх своїх рядків зникає.
 * - Запис незмінний (правка — новий запис під тим самим ключем), мапа
 *   верхнього рівня — тож двоє не створюють її одночасно. `t` — коли задум
 *   з'явився: з тих, що налазять в одному шарі, видно новіший.
 */
import * as Y from "yjs";
import { barTicks, lineTicks, TICKS } from "./cells";
import { DynamicsStepKey, isDynamicsStepKey } from "./dynamicsSteps";
import { readMeta } from "./meta";
import { spannedNotes } from "./notes/marks";
import { layout, lineKind } from "./read";
import type { Line, LineAt, Song } from "./song";

export type { DynamicsStepKey } from "./dynamicsSteps";
export { DYNAMICS_STEPS, getDynamicsStepColor, SILENCE } from "./dynamicsSteps";

/** Чия доріжка: загальна (`null`) чи учасника з цим ніком. */
export type DynamicsLayer = string | null;
/** id елемента Yjs — маркера рядка. */
export type ItemId = { client: number; clock: number };
/** Межа задуму в записі: рядок і тік від його початку (`LINE_END` — кінець рядка). */
export type PlanEdge = { line: ItemId; tick: number };
export type Plan = {
  id: string;
  layer: DynamicsLayer;
  /** Крок динаміки; `null` — лише коментар, без кольору. */
  color: DynamicsStepKey | null;
  body: string;
  author: string;
  t: number;
  start: PlanEdge;
  end: PlanEdge;
};
/** Місце в пісні: рядок і тік від його початку. */
export type PlanAt = { ln: number; tick: number };
/** Задум і де він зараз — у живих відрізках, у межах їхньої довжини. */
export type PlanView = { plan: Plan; start: PlanAt; end: PlanAt };

/** «До кінця рядка» — більше за будь-яку довжину, тож притискається до кінця. */
export const LINE_END = 1e9;

export const plansMap = (doc: Y.Doc) => doc.getMap<Plan>("plans");
export const hasPlans = (doc: Y.Doc) => plansMap(doc).size > 0;

/** Доля в тіках — одиниця знаменника (`4/4` — чверть, `6/8` — вісімка): на неї стають межі задумів на ПК (`SONG-104`). */
export function beatTicks(timeSignature: string) {
  const d = Number(timeSignature.split("/")[1]);
  return d > 0 ? TICKS / d : TICKS / 4;
}

// ── Маркери ────────────────────────────────────────────────────────────────

/** id маркера рядка (вбудованої в текст пісні Y.Map). */
export function markerId(line: Line): ItemId {
  const id = (line as unknown as { _item: { id: ItemId } | null })._item?.id;
  if (!id) throw new Error("dynamics: маркер ще не в документі");
  return { client: id.client, clock: id.clock };
}

type RawItem = { deleted: boolean; redone: ItemId | null; right: RawItem | null; content: unknown };

function itemOf(doc: Y.Doc, id: ItemId): RawItem | null {
  try {
    let item = Y.getItem(doc.store, Y.createID(id.client, id.clock)) as unknown as RawItem;
    while (item.redone) item = Y.getItem(doc.store, Y.createID(item.redone.client, item.redone.clock)) as unknown as RawItem;
    return item;
  } catch {
    return null; // такого елемента в документі немає
  }
}

const markerOfItem = (item: RawItem) => {
  const type = (item.content as { type?: unknown }).type;
  return type instanceof Y.Map ? (type as Line) : null;
};

/** Чи `id` зараз веде до маркера `line`. */
const pointsTo = (doc: Y.Doc, id: ItemId, line: Line) => {
  const item = itemOf(doc, id);
  return !!item && !item.deleted && markerOfItem(item) === line;
};

// ── Читання ────────────────────────────────────────────────────────────────

type Ctx = { lines: readonly LineAt[]; at: Map<Line, number>; len: (ln: number) => number; segment: (ln: number) => boolean };

function ctxOf(song: Song, lines: readonly LineAt[]): Ctx {
  const { timeSignature } = readMeta(song.doc);
  return {
    lines,
    at: new Map(lines.map((l, ln) => [l.line, ln])),
    len: (ln) => lineTicks(lines[ln].line, timeSignature),
    segment: (ln) => lineKind(lines[ln]) === "segment",
  };
}

/**
 * Де межа: живий рядок — він сам; видалений — місце, де він був
 * (`SONG-113`): початок — на початку наступного живого рядка, кінець — у
 * кінці попереднього.
 */
function placeOf(doc: Y.Doc, c: Ctx, edge: PlanEdge, side: "start" | "end"): PlanAt | null {
  const item = itemOf(doc, edge.line);
  const marker = item && !item.deleted ? markerOfItem(item) : null;
  if (marker && c.at.has(marker)) return { ln: c.at.get(marker)!, tick: edge.tick };
  let next: number | null = null;
  for (let r = item?.right ?? null; r; r = r.right) {
    const m = r.deleted ? null : markerOfItem(r);
    if (m && c.at.has(m)) {
      next = c.at.get(m)!;
      break;
    }
  }
  if (side === "start") return next === null ? null : { ln: next, tick: 0 };
  return { ln: (next ?? c.lines.length) - 1, tick: LINE_END };
}

/**
 * Межі задуму в живих відрізках: порожні рядки й структурні примітки часу не
 * мають — задум їх перетинає, а межа на них стає на сусідній відрізок; тіки
 * — у межах довжини рядка (`SONG-115`). `null` — від задуму нічого не
 * лишилось.
 *
 * Відрізок без тактів (нульової довжини, `SONG-131`) середини не має: межа на
 * ньому — лише по краях (`SONG-134`). Початок — його початок (тік 0), кінець
 * усередині — його кінець (`LINE_END`): задум покриває такий рядок цілим.
 * Кінець на тіку 0 — як і в будь-якому рядку, «закінчився перед ним».
 */
function normalize(c: Ctx, start: PlanAt, end: PlanAt): { start: PlanAt; end: PlanAt } | null {
  const n = c.lines.length;
  let s = start;
  for (;;) {
    if (s.ln >= n) return null;
    if (s.ln < 0) s = { ln: 0, tick: 0 };
    const len = c.len(s.ln);
    const t = len ? Math.max(0, s.tick) : 0;
    if (c.segment(s.ln) && (t < len || !len)) {
      s = { ln: s.ln, tick: t };
      break;
    }
    s = { ln: s.ln + 1, tick: 0 };
  }
  let e = end;
  for (;;) {
    if (e.ln < 0) return null;
    if (e.ln >= n) e = { ln: n - 1, tick: LINE_END };
    const len = c.len(e.ln);
    const t = len ? Math.min(e.tick, len) : e.tick > 0 ? LINE_END : 0;
    if (c.segment(e.ln) && t > 0) {
      e = { ln: e.ln, tick: t };
      break;
    }
    e = { ln: e.ln - 1, tick: LINE_END };
  }
  return before(s, e) ? { start: s, end: e } : null;
}

/** `a` раніше за `b`. */
export const before = (a: PlanAt, b: PlanAt) => a.ln < b.ln || (a.ln === b.ln && a.tick < b.tick);

/**
 * Старіший — раніше (`SONG-105`): з тих, що налазять, видно новіший. Порядок
 * показу — і на смужці (`stripeOf`), і в смузі (блоки малюють у цьому порядку).
 */
export const byAge = (a: Plan, b: Plan) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function viewOf(song: Song, c: Ctx, plan: Plan): PlanView | null {
  const start = placeOf(song.doc, c, plan.start, "start");
  const end = placeOf(song.doc, c, plan.end, "end");
  const span = start && end ? normalize(c, start, end) : null;
  return span && { plan, ...span };
}

/** Проміжок часу в живих відрізках (`normalize`): межі з запису — рядок маркера й тік. `null` — нічого не лишилось. */
export function resolveEdges(song: Song, start: PlanEdge, end: PlanEdge, lines: readonly LineAt[] = layout(song)): { start: PlanAt; end: PlanAt } | null {
  const c = ctxOf(song, lines);
  const s = placeOf(song.doc, c, start, "start");
  const e = placeOf(song.doc, c, end, "end");
  return s && e ? normalize(c, s, e) : null;
}

/** Проміжок часу від `start` до `end` у живих відрізках (`normalize`). `null` — нічого не лишилось. */
export const resolveSpan = (song: Song, start: PlanAt, end: PlanAt, lines: readonly LineAt[] = layout(song)) => normalize(ctxOf(song, lines), start, end);

/**
 * Задуми загальної доріжки по порядку початку, у живих відрізках. Задум, від
 * якого нічого не лишилось, не повертається. Задуми інших шарів (давні
 * доріжки учасників і додані) не читаються.
 */
export function resolvePlans(song: Song, lines: readonly LineAt[] = layout(song)): PlanView[] {
  const c = ctxOf(song, lines);
  const out: PlanView[] = [];
  plansMap(song.doc).forEach((plan) => {
    if (plan.layer !== null) return;
    const view = viewOf(song, c, plan);
    if (view) out.push(view);
  });
  return out.sort((a, b) => a.start.ln - b.start.ln || a.start.tick - b.start.tick || byAge(a.plan, b.plan));
}

/** Шматок смужки рядка: тіки від і до, і чий задум там видно. */
export type StripePiece = { from: number; to: number; view: PlanView };

/**
 * Скільки тіків рядка видно на смужці: його довжина, а в рядка без тактів —
 * `LINE_END`, його кінець (`SONG-134`): задум, що його покриває, фарбує його
 * цілим.
 */
export const stripeExtent = (len: number) => len || LINE_END;

/**
 * Що видно на рядку `ln` (довжиною `len` тіків) із задумів `views` одного
 * шару: шматки по порядку, де налазять — новіший (`SONG-105`). Тіки — у
 * межах `stripeExtent`.
 */
export function stripeOf(views: readonly PlanView[], ln: number, len: number): StripePiece[] {
  const extent = stripeExtent(len);
  const on = views.flatMap((view) => {
    if (ln < view.start.ln || ln > view.end.ln) return [];
    const from = view.start.ln === ln ? view.start.tick : 0;
    const to = view.end.ln === ln ? Math.min(view.end.tick, extent) : extent;
    return to > from ? [{ from, to, view }] : [];
  });
  const cuts = [...new Set(on.flatMap((p) => [p.from, p.to]))].sort((a, b) => a - b);
  const out: StripePiece[] = [];
  cuts.slice(0, -1).forEach((from, i) => {
    const to = cuts[i + 1];
    const top = on.filter((p) => p.from <= from && p.to >= to).sort((a, b) => byAge(b.view.plan, a.view.plan))[0];
    if (!top) return;
    const last = out[out.length - 1];
    if (last && last.view === top.view && last.to === from) last.to = to;
    else out.push({ from, to, view: top.view });
  });
  return out;
}

/** Колір загальної доріжки, який видно на початку рядка `ln` (`null` — нічого або лише коментар). */
export function colorAt(song: Song, ln: number, lines: readonly LineAt[] = layout(song)): DynamicsStepKey | null {
  const c = ctxOf(song, lines);
  if (!lines[ln] || !c.segment(ln)) return null;
  const first = stripeOf(resolvePlans(song, lines), ln, c.len(ln))[0];
  return first && first.from === 0 ? first.view.plan.color : null;
}

// ── Запис ──────────────────────────────────────────────────────────────────

const newId = () => `p-${Math.random().toString(36).slice(2, 10)}`;
/** Межа в запис: маркер рядка `at.ln` і тік. */
export const edgeAt = (lines: readonly LineAt[], at: PlanAt): PlanEdge => ({ line: markerId(lines[at.ln].line), tick: at.tick });

/** Новий задум загальної доріжки від `start` до `end`. Повертає id. Викликати в транзакції. */
export function addPlan(song: Song, start: PlanAt, end: PlanAt, author: string, color: DynamicsStepKey | null = null, body = ""): string {
  const lines = layout(song);
  const id = newId();
  plansMap(song.doc).set(id, { id, layer: null, color, body, author, t: Date.now(), start: edgeAt(lines, start), end: edgeAt(lines, end) });
  return id;
}

/** Змінити текст чи колір задуму. Викликати в транзакції. */
export function updatePlan(doc: Y.Doc, id: string, patch: Partial<Pick<Plan, "body" | "color">>) {
  const plan = plansMap(doc).get(id);
  if (plan && Object.entries(patch).some(([k, v]) => plan[k as keyof Plan] !== v)) plansMap(doc).set(id, { ...plan, ...patch });
}

/** Нові межі задуму. Викликати в транзакції. */
export function setPlanSpan(song: Song, id: string, start: PlanAt, end: PlanAt) {
  const plan = plansMap(song.doc).get(id);
  const lines = layout(song);
  if (plan) plansMap(song.doc).set(id, { ...plan, start: edgeAt(lines, start), end: edgeAt(lines, end) });
}

export const removePlan = (doc: Y.Doc, id: string) => plansMap(doc).delete(id);

/**
 * Місце на `ticks` пізніше за `from` — крізь відрізки (порожні й структурні
 * примітки часу не мають). За кінцем пісні — кінець останнього відрізка.
 */
export function advance(song: Song, from: PlanAt, ticks: number, lines: readonly LineAt[] = layout(song)): PlanAt {
  const c = ctxOf(song, lines);
  let at = from;
  let left = ticks;
  for (;;) {
    const length = c.len(at.ln);
    if (at.tick + left <= length) return { ln: at.ln, tick: at.tick + left };
    left -= length - at.tick;
    let next = at.ln + 1;
    while (next < lines.length && !c.segment(next)) next++;
    if (next >= lines.length) return { ln: at.ln, tick: length };
    at = { ln: next, tick: 0 };
  }
}

/** Час від початку пісні до `at` — крізь відрізки (порожні, примітки й рядки без тактів часу не мають). */
export function songTick(song: Song, at: PlanAt, lines: readonly LineAt[] = layout(song)): number {
  const c = ctxOf(song, lines);
  // Кінець рядка без тактів (`LINE_END`) — та сама мить, що його початок.
  let ticks = at.ln < lines.length ? Math.min(at.tick, c.len(at.ln)) : at.tick;
  for (let ln = 0; ln < at.ln; ln++) if (c.segment(ln)) ticks += c.len(ln);
  return ticks;
}

/** Місце за часом від початку пісні — зворотне до `songTick`; за кінцем — кінець останнього відрізка. */
export function placeAt(song: Song, ticks: number, lines: readonly LineAt[] = layout(song)): PlanAt {
  const c = ctxOf(song, lines);
  const first = lines.findIndex((_, ln) => c.segment(ln));
  return first < 0 ? { ln: 0, tick: 0 } : advance(song, { ln: first, tick: 0 }, Math.max(0, ticks), lines);
}

const songEnd = (song: Song, lines: readonly LineAt[]) => songTick(song, { ln: lines.length, tick: 0 }, lines);

/**
 * Де ляже новий задум від `at` (`SONG-107`): один такт — і поверх задумів
 * доріжки, що там уже є (`SONG-105`: новіший зверху). Біля самого кінця пісні
 * місця немає — `null`. Для показу місця до запису й для самого запису (`placePlan`).
 */
export function newPlanTarget(song: Song, at: PlanAt, lines: readonly LineAt[] = layout(song)): { start: PlanAt; end: PlanAt } | null {
  const end = newPlanSpan(song, at, lines);
  return before(at, end) ? { start: at, end } : null;
}

/** Новий задум від `at` (`newPlanTarget`). Місця немає — нічого, `null`. Викликати в транзакції. */
export function placePlan(song: Song, at: PlanAt, author: string, lines: readonly LineAt[] = layout(song)): string | null {
  const target = newPlanTarget(song, at, lines);
  return target && addPlan(song, target.start, target.end, author);
}

/**
 * Куди ляже задум `id`, відпущений з початком на `start` (`SONG-121`): туди ж,
 * тієї самої тривалості, крізь межі рядків і поверх сусідів (`SONG-105`); за
 * кінець пісні не виходить — стає впритул до кінця.
 */
export function moveTarget(song: Song, view: { start: PlanAt; end: PlanAt }, start: PlanAt, lines: readonly LineAt[] = layout(song)): { start: PlanAt; end: PlanAt } {
  const tickOf = (p: PlanAt) => songTick(song, p, lines);
  const length = tickOf(view.end) - tickOf(view.start);
  const want = tickOf(start);
  const from = Math.max(0, Math.min(want, songEnd(song, lines) - length));
  const to = from === want ? start : placeAt(song, from, lines);
  return { start: to, end: advance(song, to, length, lines) };
}

/** Перенести задум (`SONG-121`, `moveTarget`). Викликати в транзакції. */
export function movePlan(song: Song, id: string, start: PlanAt, lines: readonly LineAt[] = layout(song)) {
  const plan = plansMap(song.doc).get(id);
  const view = plan && viewOf(song, ctxOf(song, lines), plan);
  if (!view) return;
  const to = moveTarget(song, view, start, lines);
  setPlanSpan(song, id, to.start, to.end);
}

/** Межі нового задуму від `at` (`SONG-107`): один такт, з переходом у наступний відрізок, якщо до кінця менше. */
export const newPlanSpan = (song: Song, at: PlanAt, lines: readonly LineAt[] = layout(song)) =>
  advance(song, at, barTicks(readMeta(song.doc).timeSignature), lines);

/**
 * Мазок по рядках (вертикальний редактор, `SONG-68`): відрізки `markers`
 * стають на загальній доріжці кольору `color` (`null` — гумка). Цілими рядками:
 * задуми цього шару на них вирізаються (решта лишається з тим самим текстом),
 * пофарбоване стає задумом, а сусідні задуми того самого кольору впритул
 * зливаються в один (`SONG-117`). Рядки, які вже повністю такі, не чіпає.
 * Викликати в транзакції.
 */
export function paintLines(song: Song, markers: readonly Line[], color: DynamicsStepKey | null, author: string) {
  const lines = layout(song);
  const c = ctxOf(song, lines);
  const map = plansMap(song.doc);
  const views = resolvePlans(song, lines);
  const done = (ln: number) => {
    const stripe = stripeOf(views, ln, c.len(ln));
    if (color === null) return stripe.length === 0;
    return stripe.length === 1 && stripe[0].from === 0 && stripe[0].to === stripeExtent(c.len(ln)) && stripe[0].view.plan.color === color;
  };
  const todo = [...new Set(markers.flatMap((m) => (c.at.has(m) ? [c.at.get(m)!] : [])))]
    .filter((ln) => c.segment(ln) && !done(ln))
    .sort((a, b) => a - b);
  if (!todo.length) return;
  const cut = new Set(todo);

  // Вирізати пофарбовані рядки із задумів цього шару: решта — тим самим задумом (перший шматок) і копіями.
  views.forEach(({ plan, start, end }) => {
    if (!todo.some((ln) => ln >= start.ln && ln <= end.ln)) return;
    const parts: { start: PlanEdge; end: PlanEdge }[] = [];
    let open: PlanEdge | null = cut.has(start.ln) ? null : plan.start;
    for (let ln = start.ln; ln <= end.ln; ln++) {
      if (cut.has(ln)) {
        if (open) parts.push({ start: open, end: { line: markerId(lines[ln - 1].line), tick: LINE_END } });
        open = null;
      } else if (!open) open = { line: markerId(lines[ln].line), tick: 0 };
    }
    if (open) parts.push({ start: open, end: plan.end });
    const kept = parts.filter((p) => viewOf(song, c, { ...plan, ...p }));
    if (!kept.length) return void map.delete(plan.id);
    kept.forEach((p, i) => {
      const id = i === 0 ? plan.id : newId();
      map.set(id, { ...plan, id, ...p });
    });
  });
  if (color === null) return;

  // Пофарбоване — задумами по шматках поспіль, і злити з сусідами того самого кольору.
  const runs: [number, number][] = [];
  todo.forEach((ln) => {
    const last = runs[runs.length - 1];
    if (last && last[1] === ln - 1) last[1] = ln;
    else runs.push([ln, ln]);
  });
  const now = Date.now();
  runs.forEach(([a, b]) => {
    const id = newId();
    map.set(id, { id, layer: null, color, body: "", author, t: now, start: { line: markerId(lines[a].line), tick: 0 }, end: { line: markerId(lines[b].line), tick: LINE_END } });
    joinNeighbours(song, c, id);
  });
}

/**
 * Злити задум `id` із задумами того самого шару й кольору, що впритул до
 * нього цілими рядками: закінчуються в кінці відрізка одразу перед ним чи
 * починаються на початку відрізка одразу після (`SONG-117`). Текст лишається
 * (обидва — через « / »).
 */
function joinNeighbours(song: Song, c: Ctx, id: string) {
  const map = plansMap(song.doc);
  const me = map.get(id);
  const view = me && viewOf(song, c, me);
  if (!me || !view) return;
  const same = resolvePlans(song, c.lines).filter((v) => v.plan.id !== id && v.plan.color === me.color);
  const a = view.start.ln;
  const b = view.end.ln;
  const left = view.start.tick === 0 && a > 0 && c.segment(a - 1) ? same.find((v) => v.end.ln === a - 1 && v.end.tick >= c.len(a - 1)) : undefined;
  const right = view.end.tick >= c.len(b) && b + 1 < c.lines.length && c.segment(b + 1) ? same.find((v) => v.start.ln === b + 1 && v.start.tick === 0) : undefined;
  if (!left && !right) return;
  const body = [left?.plan.body, me.body, right?.plan.body].filter((x) => x?.trim()).join(" / ");
  const keep = left?.plan ?? me;
  [left, right].forEach((v) => v && v.plan.id !== keep.id && map.delete(v.plan.id));
  if (keep.id !== id) map.delete(id);
  map.set(keep.id, { ...keep, color: me.color, body, t: me.t, start: (left?.plan ?? me).start, end: (right?.plan ?? me).end });
}

// ── Правила рядків ─────────────────────────────────────────────────────────

/**
 * Усе, що має межі в часі: задуми й примітки, правлені в смузі (`notes/time.ts`).
 * Правила рядків переписують межі обох однаково.
 */
function spans(song: Song): { start: PlanEdge; end: PlanEdge; set: (start: PlanEdge, end: PlanEdge) => void }[] {
  const map = plansMap(song.doc);
  return [
    ...Array.from(map.values(), (plan) => ({ start: plan.start, end: plan.end, set: (start: PlanEdge, end: PlanEdge) => map.set(plan.id, { ...plan, start, end }) })),
    ...spannedNotes(song).map(({ map: notes, note }) => ({
      ...note.span,
      set: (start: PlanEdge, end: PlanEdge) => notes.set(note.id, { ...note, span: { start, end } }),
    })),
  ];
}

/**
 * Enter (`SONG-69`): рядок `line` поділили, нова частина `next` — одразу
 * після. Задуми (і примітки з часом), що закінчувались у кінці рядка,
 * тягнуться й на нову частину: пофарбоване лишається пофарбованим. Викликати
 * в транзакції Enter, коли `next` уже в документі.
 */
export function splitPlans(song: Song, line: Line, next: Line) {
  const length = lineTicks(line, readMeta(song.doc).timeSignature);
  spans(song).forEach(({ start, end, set }) => {
    // Кінець на тіку 0 — «закінчився перед рядком», навіть у рядку без тактів (`normalize`).
    if (end.tick >= length && end.tick > 0 && pointsTo(song.doc, end.line, line)) set(start, { line: markerId(next), tick: LINE_END });
  });
}

/**
 * Склеювання (`SONG-112`): маркер рядка `gone` зникає, його час лягає в
 * рядок `into` зі зсувом `shift` тіків. Межі в `gone` переходять у `into`
 * зі зсувом; кінці «до кінця `into`» стають кінцем його першої частини, щоб
 * склеювання не перефарбовувало час. Викликати, поки маркер `gone` ще в
 * документі, у транзакції склеювання.
 */
export function mergePlans(song: Song, into: Line, gone: Line, shift: number) {
  spans(song).forEach(({ start, end, set }) => {
    const moveStart = pointsTo(song.doc, start.line, gone);
    const moveEnd = pointsTo(song.doc, end.line, gone);
    const clipEnd = !moveEnd && shift > 0 && end.tick > shift && pointsTo(song.doc, end.line, into);
    if (!moveStart && !moveEnd && !clipEnd) return;
    const to = markerId(into);
    set(moveStart ? { line: to, tick: start.tick + shift } : start, moveEnd ? { line: to, tick: end.tick + shift } : clipEnd ? { ...end, tick: shift } : end);
  });
}

/**
 * Межу сусідніх рядків `left` і `right` пересунули на `by` тіків (`rowBreak.ts`):
 * усе, що мало межі в часі, лишається, де звучало, — міняється лише, від
 * котрого рядка його лічать. `length` — скільки тривав `left`. Викликати в транзакції.
 */
export function movePlansBorder(song: Song, left: Line, right: Line, length: number, by: number) {
  const border = length + by;
  const lines = layout(song).map((l) => l.line);
  // Рядки між ними часу не мають: межа на такому — кінець `left`.
  const between = lines.slice(lines.indexOf(left) + 1, lines.indexOf(right));
  const moved = (edge: PlanEdge, side: "start" | "end"): PlanEdge => {
    const on = (line: Line) => pointsTo(song.doc, edge.line, line);
    const onRight = on(right);
    if (!onRight && !on(left) && !between.some(on)) return edge;
    const at = onRight ? length + edge.tick : on(left) ? Math.min(edge.tick, length) : length;
    if (side === "start" ? at < border : at <= border) return { line: markerId(left), tick: side === "end" && at === border ? LINE_END : at };
    return { line: markerId(right), tick: onRight && edge.tick === LINE_END ? LINE_END : at - border };
  };
  spans(song).forEach(({ start, end, set }) => {
    const [a, b] = [moved(start, "start"), moved(end, "end")];
    if (a !== start || b !== end) set(a, b);
  });
}

// ── Записане до 2026-12-05 ─────────────────────────────────────────────────

/** Колір на маркері рядка — так динаміку зберігали до задумів. */
export const legacyDynamics = (lines: readonly Line[]) =>
  lines.some((line) => line.has("dynamics") || ((line.get("dynamicsBy") as Y.Map<unknown> | undefined)?.size ?? 0) > 0);

/**
 * Відрізки поспіль одного кольору — задумами загальної доріжки (засів пісні,
 * перенесення старої динаміки). id — з маркера першого рядка, тож двоє, що
 * переносять ту саму пісню одночасно, пишуть той самий запис, а не два.
 * Викликати в транзакції.
 */
export function writeRuns(song: Song, colorOf: (l: LineAt, ln: number) => DynamicsStepKey | null, lines: readonly LineAt[] = layout(song)) {
  const map = plansMap(song.doc);
  let run: { a: number; b: number; color: DynamicsStepKey } | null = null;
  const flush = () => {
    if (!run) return;
    const start = markerId(lines[run.a].line);
    const id = `d-*-${start.client}-${start.clock}`;
    map.set(id, { id, layer: null, color: run.color, body: "", author: "", t: 0, start: { line: start, tick: 0 }, end: { line: markerId(lines[run.b].line), tick: LINE_END } });
    run = null;
  };
  lines.forEach((l, ln) => {
    const color = lineKind(l) === "segment" ? colorOf(l, ln) : null;
    if (run && color === run.color && run.b === ln - 1) run.b = ln;
    else {
      flush();
      if (color) run = { a: ln, b: ln, color };
    }
  });
  flush();
}

/**
 * Перенести динаміку, записану на маркерах рядків, у задуми загальної
 * доріжки (`SONG-118`). Давня особиста динаміка (`dynamicsBy`) не
 * переноситься — доріжок учасників із задумами більше немає (ADR-0022).
 * Викликати в транзакції.
 */
export function upgradeDynamics(song: Song) {
  const lines = layout(song);
  const key = (value: unknown) => (isDynamicsStepKey(value) ? value : null);
  writeRuns(song, ({ line }) => key(line.get("dynamics")), lines);
  lines.forEach(({ line }) => {
    if (line.has("dynamics")) line.delete("dynamics");
    if (line.has("dynamicsBy")) line.delete("dynamicsBy");
  });
}
