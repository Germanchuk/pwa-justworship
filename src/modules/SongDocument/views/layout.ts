/**
 * Розкладка екрана пісні (зміна `song-views`, `SONG-163`–`SONG-167`): які
 * вигляди на екрані, у якому порядку, які в них редактори й доріжки і чиїми
 * очима кожен. Сховище модуля поза React — як було `useSongFormat`: пісня на
 * екрані одна, тож і розкладка одна.
 *
 *   один вигляд     — як до 2026-12-20: редактор за екраном (`kind: null`) чи
 *                     вибраний руками для цієї пісні (`songEditor:<id>`, `SONG-124`)
 *   кілька виглядів — однаково для всіх пісень на пристрої (`songViews:layout`),
 *                     доріжки — для кожної пісні (`songViews:<id>`) (`SONG-167`);
 *                     на телефоні вигляд завжди один (`SONG-165`): розкладку не читаємо й не чіпаємо
 *
 * Над табами й кахоном, коли вигляд один, стоїть вигляд пісні (`SONG-173`):
 * Аркуш чи Смуга — пристрій пам'ятає для всіх пісень (`songViews:companion`).
 *
 * Чиїми очима (`viewers`) пристрій не пам'ятає, як і раніше: `null` — спільний
 * вибір у «⋯ → Показ» (redux), масив — свій вибір вигляду (`SONG-169`).
 */
import { useSyncExternalStore } from "react";
import { limitsNow } from "./limits";

/** Назви — за положенням, у якому редактор зручний, а не в якому він обов'язково. */
export type SongEditorKind = "horizontal" | "vertical" | "lane";
export type Pane = {
  id: string;
  /** `null` — за екраном (лише коли вигляд один, `SONG-97`). */
  kind: SongEditorKind | null;
  /** Доріжка редактора `lane`; `null` — перша доріжка табів (чи кахона) у пісні. */
  lane: string | null;
  /** Чиїми очима; `null` — спільний вибір у «⋯». */
  viewers: string[] | null;
};
/** Що стоїть над табами й кахоном, коли вигляд один (`SONG-173`). */
export type Companion = "vertical" | "horizontal";

type State = { panes: Pane[]; companion: Companion };

const KINDS: readonly SongEditorKind[] = ["horizontal", "vertical", "lane"];
const SINGLE_KEY = (songId: string | number) => `songEditor:${songId}`;
const LAYOUT_KEY = "songViews:layout";
const LANES_KEY = (songId: string | number) => `songViews:${songId}`;
const COMPANION_KEY = "songViews:companion";

let seq = 0;
const newId = () => `p${++seq}`;
const single = (kind: SongEditorKind | null = null, lane: string | null = null): Pane => ({ id: newId(), kind, lane: kind === "lane" ? lane : null, viewers: null });

let state: State = { panes: [single()], companion: readCompanion() };
let songKey: string | number | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());
const set = (next: Partial<State>, persist = true) => {
  state = { ...state, ...next };
  if (persist) save();
  notify();
};

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // приватний режим / заборонене сховище — вибір просто не переживе сесію
  }
}
const kindOf = (raw: unknown): SongEditorKind | null => (raw === "akim" ? "lane" : (KINDS.find((k) => k === raw) ?? null));

function readCompanion(): Companion {
  return read<string>(COMPANION_KEY) === "horizontal" ? "horizontal" : "vertical";
}

/** Що пристрій пам'ятає для пісні; зіпсоване чи чуже — як нічого (старі записи `akim` — це `lane`). */
function load(songId: string | number): Pane[] {
  const multi = limitsNow().max > 1 ? read<{ kind?: unknown }[]>(LAYOUT_KEY) : null;
  const kinds = Array.isArray(multi) ? multi.map((p) => kindOf(p?.kind)).filter((k): k is SongEditorKind => !!k) : [];
  if (kinds.length > 1) {
    const lanes = read<unknown[]>(LANES_KEY(songId));
    return kinds.map((kind, i) => single(kind, Array.isArray(lanes) && typeof lanes[i] === "string" ? (lanes[i] as string) : null));
  }
  const one = read<{ kind?: unknown; lane?: unknown }>(SINGLE_KEY(songId));
  const kind = kindOf(one?.kind);
  return [single(kind, kind === "lane" && typeof one?.lane === "string" ? one.lane : null)];
}

function save() {
  write(COMPANION_KEY, state.companion === "vertical" ? null : state.companion);
  if (songKey === null) return;
  const { panes } = state;
  if (panes.length > 1) {
    write(LAYOUT_KEY, panes.map((p) => ({ kind: p.kind ?? "vertical" })));
    write(LANES_KEY(songKey), panes.map((p) => p.lane));
    return;
  }
  if (limitsNow().max > 1) write(LAYOUT_KEY, null);
  const [p] = panes;
  write(SINGLE_KEY(songKey), p.kind ? { kind: p.kind, lane: p.lane } : null);
}

/**
 * Пісня `songId` відкрилась — розкладка, яку для неї пам'ятає пристрій.
 * `quiet` — під час рендера, до підписників (без сповіщення). Повертає «пісню
 * закрили»: далі знову один вигляд за екраном, пам'ять лишається.
 */
export function openSongLayout(songId: string | number, quiet = false): () => void {
  songKey = songId;
  state = { ...state, panes: load(songId) };
  if (!quiet) notify();
  return () => {
    if (songKey !== songId) return;
    songKey = null;
    state = { ...state, panes: [single()] };
    notify();
  };
}

const patch = (id: string, change: Partial<Pane>) => set({ panes: state.panes.map((p) => (p.id === id ? { ...p, ...change } : p)) });

/** Редактор вигляду `id` (для `lane` — ще й доріжка); `null` — знову за екраном (лише один вигляд). */
export function choosePaneEditor(id: string, kind: SongEditorKind | null, lane: string | null = null) {
  const p = state.panes.find((x) => x.id === id);
  if (!p || (p.kind === kind && p.lane === (kind === "lane" ? lane : null))) return;
  patch(id, { kind: kind ?? (state.panes.length > 1 ? "vertical" : null), lane: kind === "lane" ? lane : null });
}

/** Новий вигляд праворуч чи знизу (`SONG-166`). Перший вигляд «за екраном» отримує свій редактор явно. */
export function addPane(kind: SongEditorKind, lane: string | null, firstKind: SongEditorKind) {
  const panes = state.panes.map((p) => (p.kind ? p : { ...p, kind: firstKind }));
  set({ panes: [...panes, single(kind, lane)] });
}

/** Прибрати вигляд (`✕`, `SONG-164`); останній не прибирається. */
export function removePane(id: string) {
  if (state.panes.length < 2) return;
  set({ panes: state.panes.filter((p) => p.id !== id) });
}

/** «Один вигляд» (`SONG-166`): лишити `id` (чиїми очима — знову спільний вибір). */
export function keepOnlyPane(id: string) {
  const p = state.panes.find((x) => x.id === id) ?? state.panes[0];
  set({ panes: [{ ...p, viewers: null }] });
}

export function setPaneViewers(id: string, viewers: string[] | null) {
  set({ panes: state.panes.map((p) => (p.id === id ? { ...p, viewers } : p)) }, false);
}

export function setCompanion(companion: Companion) {
  if (companion !== state.companion) set({ companion });
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export const usePanes = () => useSyncExternalStore(subscribe, () => state.panes);
export const useCompanion = () => useSyncExternalStore(subscribe, () => state.companion);
export const getPanes = () => state.panes;
export const subscribeLayout = subscribe;
