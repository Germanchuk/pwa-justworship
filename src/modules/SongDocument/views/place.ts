/**
 * Місце в пісні — одне на екран (`SONG-168`, ADR-0024). Вигляд, який
 * гортнули (рукою, колесом, курсором правки, програванням доріжки), веде:
 * його прокрутку вісь перекладає в місце — рядок, що звучить, і частку в ньому,
 * — а решта виглядів ставлять свою прокрутку під це місце в тому самому кадрі.
 *
 *   scroll у A (не мій запис) → lead = A → rAF:
 *     1. місце з A: мітка (`focusAt`) → рядок і частка — двійковим пошуком по кешу прольотів
 *     2. для B, C…: прокрутка, за якої мітка стоїть на тому місці (`scrollFor`) — запис і читання назад
 *
 * Поза React: на прокрутці нічого не перемальовується. Прольоти рядків кожного
 * вигляду кешуються й перераховуються лише на зміну розмітки
 * (`ResizeObserver`) чи пісні, а не на кожен кадр — для старих планшетів
 * (`SONG-172`). Поки екран слідує за автоскролом, вигляди рухає він
 * (`SCROLL-49`), і місце чекає (`setPlaceSuspended`).
 *
 * Вигляд розміру «рядок» (над табами в правці, `SONG-173`) сам не веде: він
 * плавно пливе до акорду, на якому людина зараз (`moment.ts`, `SONG-205`): Аркуш —
 * рядком пісні, низом до низу коробки (над перемикачем), Смуга — самим акордом.
 */
import { layout, lineKind, lineTicks, readMeta, type Song } from "../model";
import { axisOf, isSideways, spanAt, trackOf, type Span, type Where } from "../autoscroll/axes";
import { focusAt, scrollFor, type Track } from "../autoscroll/focus";
import type { TimedLine } from "../autoscroll/run";
import { onFrameFirst } from "./frame";
import { momentNow, onMoment } from "./moment";
import { frameClock } from "../editor/playback/follow";

/**
 * Місце — точка на ламаній з меж рядків: `k` — відрізок між сусідніми межами
 * (`stops`), `f` — частка в ньому. Межі в кожного вигляду свої, відрізки —
 * спільні: рядок, проміжок між рядками (структурна примітка, порожнє), край
 * пісні. Тож і мітка між рядками стає в усіх виглядах між тими самими рядками.
 */
type Place = { k: number; f: number };

/**
 * Межі вигляду вздовж осі мітки: початок, далі для кожного рядка — його
 * початок і кінець, наприкінці — кінець. Не спадають. `size` — довжина вмісту,
 * за якої їх міряли: такти вокалу стали ширші — прокрутка міняється раніше,
 * ніж про це скаже `ResizeObserver`, і старі межі на кадр зсунули б решту виглядів.
 */
type Geometry = { size: number; stops: number[]; track: Track | null };
type Entry = {
  id: string;
  where: Where;
  box: HTMLElement;
  song: Song;
  /** Лише показує рядок моменту (`SONG-173`). */
  row: boolean;
  /** Рух рядка (лише `row`): куди пливе, де зараз — з дробом, бо прокрутку браузер округлює, — і кадр, що його веде. */
  glide: { goal: number; at: number; raf: number } | null;
  geo: Geometry | null;
  /** Що коробка показала після мого запису — щоб свій запис не вважати жестом. */
  wrote: number | null;
};

/** Низ вигляду-рядка, який затуляє перемикач «Аркуш / Смуга» на його межі: рядок пісні стає над ним. */
const ROW_FOOT_PX = 16;

const entries = new Map<string, Entry>();
let lead: string | null = null;
let place: Place | null = null;
let suspended = false;
let linesCache: { key: unknown; lines: TimedLine[] } | null = null;

/**
 * Рядки, по яких вигляди стають на одне місце: усі рядки пісні, а не лише ті,
 * що мають такти, — у більшості пісень тактів немає (`SONG-131`), а гортати
 * разом треба й їх. Довжина рядка без тактів — один тік: нею лише ділять
 * проміжок між схованими рядками (`spanAt`).
 */
function linesOf(song: Song): TimedLine[] {
  const key = layout(song);
  if (linesCache?.key !== key) {
    const { timeSignature } = readMeta(song.doc);
    const lines = key.flatMap((l, ln) => (lineKind(l) === "segment" ? [{ ln, ticks: lineTicks(l.line, timeSignature) || 1 }] : []));
    linesCache = { key, lines };
  }
  return linesCache.lines;
}

function geometry(e: Entry, lines: TimedLine[]): Geometry | null {
  const size = isSideways(e.where) ? e.box.scrollWidth : e.box.scrollHeight;
  if (e.geo?.size === size) return e.geo;
  const axis = axisOf(e.where, e.box);
  if (!axis) return null;
  const own = new Map<number, Span | null>();
  const span = (ln: number) => {
    if (!own.has(ln)) own.set(ln, axis.span(ln));
    return own.get(ln)!;
  };
  const track = trackOf(axis, lines);
  if (!track) return (e.geo = { size, stops: [], track: null });
  const stops = [Math.min(focusAt(track, 0), track.first)];
  for (let i = 0; i < lines.length; i++) {
    const s = spanAt(span, lines, i);
    const last = stops[stops.length - 1];
    const a = Math.max(last, s?.a ?? last);
    stops.push(a, Math.max(a, s?.b ?? a));
  }
  stops.push(Math.max(stops[stops.length - 1], focusAt(track, axis.max)));
  e.geo = { size, stops, track };
  return e.geo;
}

const read = (e: Entry) => (isSideways(e.where) ? e.box.scrollLeft : e.box.scrollTop);
const write = (e: Entry, v: number) => {
  if (isSideways(e.where)) e.box.scrollLeft = v;
  else e.box.scrollTop = v;
  e.wrote = read(e);
};

function placeOf(e: Entry, lines: TimedLine[]): Place | null {
  const g = geometry(e, lines);
  if (!g?.track || g.stops.length < 2) return null;
  const { stops } = g;
  const c = focusAt(g.track, read(e));
  // Останній відрізок, що починається не пізніше мітки.
  let [lo, hi] = [0, stops.length - 2];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (stops[mid] <= c) lo = mid;
    else hi = mid - 1;
  }
  const w = stops[lo + 1] - stops[lo];
  return { k: lo, f: w > 0 ? Math.min(1, Math.max(0, (c - stops[lo]) / w)) : 0 };
}

/** Рядок місця (номер серед рядків): у проміжку — наступний, до першого — перший. */
const lineOfPlace = (p: Place, n: number) => (p.k === 0 ? 0 : p.k % 2 === 1 ? (p.k - 1) / 2 : Math.min(n - 1, p.k / 2));

/** За скільки секунд рядок наздоганяє свою ціль (стала згасання). */
const GLIDE_S = 0.12;

/**
 * Рядок пливе до `v`; перший раз — одразу там. Не `scrollTo({ behavior: "smooth" })`:
 * WebKit на довгій Смузі від нього завмирав (Playwright, 2026-12-29).
 */
function glide(e: Entry, v: number) {
  if (!e.glide) {
    write(e, v);
    e.glide = { goal: v, at: v, raf: 0 };
    return;
  }
  const move = e.glide;
  move.goal = v;
  if (move.raf) return;
  const clock = frameClock();
  const step = (now: number) => {
    const left = move.goal - move.at;
    const there = Math.abs(left) < 0.5;
    move.at = there ? move.goal : move.at + left * (1 - Math.exp(-clock(now) / GLIDE_S));
    write(e, move.at);
    move.raf = there ? 0 : requestAnimationFrame(step);
  };
  move.raf = requestAnimationFrame(step);
}

function placeTo(e: Entry, p: Place, lines: TimedLine[]) {
  const g = geometry(e, lines);
  if (!g?.track || g.stops.length !== lines.length * 2 + 2) return;
  const { stops } = g;
  const max = isSideways(e.where) ? e.box.scrollWidth - e.box.clientWidth : e.box.scrollHeight - e.box.clientHeight;
  let target: number;
  const now = e.row ? momentNow() : null;
  const at = now ? lines.findIndex((l) => l.ln === now.ln) : -1;
  if (at >= 0) p = { k: 1 + 2 * at, f: now!.tick / lines[at].ticks };
  if (e.row && !isSideways(e.where)) {
    // Рядок: увесь рядок пісні низом до низу коробки — над ним картка примітки, якщо є (`SONG-173`).
    // Довгий, перенесений, вищий за коробку — тією частиною, де акорд: від верху до низу за часткою рядка.
    const i = lineOfPlace(p, lines.length);
    const [top, bottom] = [stops[1 + 2 * i], stops[2 + 2 * i]];
    const room = e.box.clientHeight - ROW_FOOT_PX;
    target = bottom - room - Math.max(0, bottom - top - room) * (at >= 0 ? 1 - p.f : 0);
  } else {
    const k = Math.min(p.k, stops.length - 2);
    target = scrollFor(g.track, stops[k] + (stops[k + 1] - stops[k]) * p.f);
  }
  const v = Math.min(Math.max(0, target), Math.max(0, max));
  if (e.row) glide(e, v);
  else if (Math.abs(read(e) - v) >= 1) write(e, v);
}

/** Вигляд, що веде: останній гортнутий, а як такого немає — перший, що вміє вести. */
function leader(): Entry | null {
  const l = lead ? entries.get(lead) : null;
  if (l && !l.row) return l;
  for (const e of entries.values()) if (!e.row) return e;
  return null;
}

function sync() {
  if (suspended) return;
  const l = leader();
  if (!l) return;
  const lines = linesOf(l.song);
  const p = placeOf(l, lines);
  if (!p) return;
  place = p;
  l.wrote = read(l);
  for (const e of entries.values()) if (e !== l) placeTo(e, p, lines);
}

const schedule = () => onFrameFirst(sync);

/**
 * Вигляд `id` гортається в `box` (вісь `where`). Повертає «прибрати». Новий
 * вигляд одразу стає на місце того, що веде.
 */
export function registerPane(id: string, where: Where, box: HTMLElement, song: Song, opts: { row?: boolean } = {}): () => void {
  const e: Entry = { id, where, box, song, row: !!opts.row, glide: null, geo: null, wrote: null };
  entries.set(id, e);
  const onScroll = () => {
    // Свій запис повернувся подією — не жест. Решта (рука, курсор, програвання) — цей вигляд веде.
    if (e.wrote !== null && Math.abs(read(e) - e.wrote) < 1.5) return;
    if (e.row) return;
    lead = id;
    schedule();
  };
  const onInput = () => {
    if (!e.row) lead = id;
  };
  const opts2 = { passive: true, capture: true } as const;
  box.addEventListener("scroll", onScroll, { passive: true });
  box.addEventListener("pointerdown", onInput, opts2);
  box.addEventListener("touchstart", onInput, opts2);
  box.addEventListener("wheel", onInput, opts2);
  box.addEventListener("keydown", onInput, opts2);
  // Розмітка змінилась (правка, картки, ширина вигляду, шрифти) — прольоти заново, вигляди — знову на одне місце.
  const resized = new ResizeObserver(() => {
    e.geo = null;
    schedule();
  });
  resized.observe(box);
  if (box.firstElementChild) resized.observe(box.firstElementChild);
  // Правка — пачкою: на кожну букву міряти всі рядки всіх виглядів старому планшету задорого.
  let docTimer = 0;
  const onDoc = () => {
    window.clearTimeout(docTimer);
    docTimer = window.setTimeout(() => {
      e.geo = null;
      schedule();
    }, 150);
  };
  song.doc.on("afterTransaction", onDoc);
  const offMoment = e.row ? onMoment(schedule) : null;
  schedule();
  return () => {
    offMoment?.();
    if (e.glide) cancelAnimationFrame(e.glide.raf);
    entries.delete(id);
    if (lead === id) lead = null;
    box.removeEventListener("scroll", onScroll);
    box.removeEventListener("pointerdown", onInput, opts2);
    box.removeEventListener("touchstart", onInput, opts2);
    box.removeEventListener("wheel", onInput, opts2);
    box.removeEventListener("keydown", onInput, opts2);
    resized.disconnect();
    window.clearTimeout(docTimer);
    song.doc.off("afterTransaction", onDoc);
  };
}

/** Автоскрол рухає вигляди сам (`SCROLL-49`); відпустив — вигляди вже на одній миті. */
export function setPlaceSuspended(on: boolean) {
  suspended = on;
  if (!on) schedule();
}

/** Вигляд, якого торкались останнім: його id без суфікса вигляду над табами. */
export const leadPane = (): string | null => lead?.split(":")[0] ?? null;

/** Звідки стартувати автоскрол кнопкою екрана: вісь вигляду, що веде. */
export function leadAxis(): { where: Where; box: HTMLElement } | null {
  const l = leader();
  return l && { where: l.where, box: l.box };
}

/** Останнє місце (для тестів і налагодження). */
export const currentPlace = () => place;
