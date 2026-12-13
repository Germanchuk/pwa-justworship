/**
 * Формат пісні. За замовчуванням — за екраном (`SONG-97`), у такому порядку:
 *
 * - `landscape` — телефон лежачи: смуга на весь екран (`strip/StripSong`).
 *   Низький екран у ландшафті й палець, а не миша: планшет і ноутбук із
 *   низьким вікном сюди не потрапляють.
 * - `phone` — **вузьке вертикальне вікно** (як телефон стоячи), хоч би який
 *   пристрій: редактор Slate, але простий — лише слова й акорди. Вузьке —
 *   це вузьке, і на ПК теж. Решту людина бачить, перегорнувши телефон чи
 *   розширивши вікно.
 * - `desktop` — ПК (миша): той самий горизонтальний редактор, що лежачи
 *   (`strip/StripSong`, `SONG-120`).
 * - `tablet` — решта (планшет): редактор Slate з усіма доріжками.
 *
 * Редактор можна вибрати й руками: «⋯» → «Редактор» (`SONG-124`), хоч би як
 * стоїть екран. Вибір — для цієї пісні, і пристрій його пам'ятає
 * (`rememberSongEditor`): пісня знову відкривається в ньому. Вибір міняє лише
 * те, ЯКИЙ редактор; яким із двох його видів показати, вирішують ті самі
 * правила екрана: горизонтальний — миша чи дотик (`desktop` / `landscape`),
 * вертикальний — вузьке вікно чи ні (`phone` / `tablet`).
 *
 * - `lane` — **редактор доріжки на нотному стані**: табів (`SONG-135`) чи
 *   ударних (`SONG-155`) — за видом доріжки. Лише з вибору, за екраном не
 *   вибирається ніколи. Завжди вертикальний, один вигляд на будь-якому
 *   екрані. Разом з ним вибирається й доріжка (`chosenLane`). До 2026-12-13
 *   (2.15) він звався `akim` і був лише для табів — так записаний вибір
 *   пристрій теж читає.
 */
import { useSyncExternalStore } from "react";

export type SongFormat = "landscape" | "desktop" | "tablet" | "phone" | "lane";
/** Назви — за положенням, у якому редактор зручний, а не в якому він обов'язково. */
export type SongEditorKind = "horizontal" | "vertical" | "lane";

const LANDSCAPE = "(orientation: landscape) and (max-height: 500px) and (pointer: coarse)";
/** Як телефон стоячи: вужче за 640 px (iPad mini стоячи — 744) і вище, ніж ширше. */
const NARROW = "(max-width: 639px) and (orientation: portrait)";
const DESKTOP = "(hover: hover) and (pointer: fine)";

const media = (query: string) => (typeof window === "undefined" ? null : window.matchMedia(query));

let chosen: SongEditorKind | null = null;
/** Доріжка редактора `lane`; `null` — перша доріжка табів у пісні. */
let chosenLane: string | null = null;
/** Ключ пам'яті відкритої пісні (`rememberSongEditor`). */
let memoryKey: string | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

const KINDS: readonly SongEditorKind[] = ["horizontal", "vertical", "lane"];

/** Вибрати редактор руками (для `lane` — ще й доріжку); `null` — знову за екраном. Пристрій пам'ятає вибір для цієї пісні. */
export function chooseSongEditor(next: SongEditorKind | null, lane: string | null = null) {
  const nextLane = next === "lane" ? lane : null;
  if (next === chosen && nextLane === chosenLane) return;
  chosen = next;
  chosenLane = nextLane;
  if (memoryKey) {
    try {
      if (next) localStorage.setItem(memoryKey, JSON.stringify({ kind: next, lane: nextLane }));
      else localStorage.removeItem(memoryKey);
    } catch {
      // приватний режим / заборонене сховище — вибір просто не переживе сесію
    }
  }
  notify();
}

/** Що пристрій пам'ятає для пісні `songId`; зіпсоване чи чуже — як нічого. */
function recall(songId: string | number): { kind: SongEditorKind | null; lane: string | null } {
  try {
    const raw = JSON.parse(localStorage.getItem(`songEditor:${songId}`) ?? "null") as { kind?: unknown; lane?: unknown } | null;
    const kind = raw?.kind === "akim" ? "lane" : (KINDS.find((k) => k === raw?.kind) ?? null);
    return { kind, lane: kind === "lane" && typeof raw?.lane === "string" ? raw.lane : null };
  } catch {
    return { kind: null, lane: null };
  }
}

/**
 * Пісня `songId` відкрилась — повернути вибраний для неї редактор. `quiet` —
 * під час рендера, до підписників (без сповіщення). Повертає «пісню
 * закрили»: далі знову за екраном, пам'ять лишається.
 */
export function rememberSongEditor(songId: string | number, quiet = false): () => void {
  const key = `songEditor:${songId}`;
  memoryKey = key;
  const { kind, lane } = recall(songId);
  chosen = kind;
  chosenLane = lane;
  if (!quiet) notify();
  return () => {
    if (memoryKey !== key) return;
    memoryKey = null;
    chosen = null;
    chosenLane = null;
    notify();
  };
}

const kindOf = (format: SongFormat): SongEditorKind =>
  format === "lane" ? "lane" : format === "landscape" || format === "desktop" ? "horizontal" : "vertical";

const formatNow = (): SongFormat => {
  if (chosen === "lane") return "lane";
  const byScreen: SongFormat = media(LANDSCAPE)?.matches
    ? "landscape"
    : media(NARROW)?.matches
      ? "phone"
      : media(DESKTOP)?.matches
        ? "desktop"
        : "tablet";
  if (!chosen || chosen === kindOf(byScreen)) return byScreen;
  if (chosen === "horizontal") return media(DESKTOP)?.matches ? "desktop" : "landscape";
  return media(NARROW)?.matches ? "phone" : "tablet";
};

function subscribe(fn: () => void) {
  const all = [media(LANDSCAPE), media(NARROW), media(DESKTOP)];
  all.forEach((m) => m?.addEventListener("change", fn));
  listeners.add(fn);
  return () => {
    all.forEach((m) => m?.removeEventListener("change", fn));
    listeners.delete(fn);
  };
}

export const useSongFormat = () => useSyncExternalStore(subscribe, formatNow);

/** Який редактор зараз показано — для перемикача в «⋯». */
export const useSongEditorKind = () => kindOf(useSongFormat());

/** Доріжка, вибрана для редактора `lane`; `null` — перша доріжка табів у пісні. */
export const useChosenLane = () => useSyncExternalStore(subscribe, () => chosenLane);
