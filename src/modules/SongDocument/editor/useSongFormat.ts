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
 * Редактор можна вибрати й руками з «⋯» (`SONG-124`), хоч би як стоїть
 * екран, — лише для цієї пісні: вибір живе, поки відкритий її редактор
 * (`SongEditor` скидає його, коли зникає). Вибір міняє лише те, ЯКИЙ
 * редактор; яким із двох його видів показати, вирішують ті самі правила
 * екрана: горизонтальний — миша чи дотик (`desktop` / `landscape`),
 * вертикальний — вузьке вікно чи ні (`phone` / `tablet`).
 *
 * - `akim` — **редактор для Акіма** (`SONG-135`): лише з «⋯», за екраном не
 *   вибирається ніколи. Завжди вертикальний, один вигляд на будь-якому екрані.
 */
import { useSyncExternalStore } from "react";

export type SongFormat = "landscape" | "desktop" | "tablet" | "phone" | "akim";
/** Назви — за положенням, у якому редактор зручний, а не в якому він обов'язково. */
export type SongEditorKind = "horizontal" | "vertical" | "akim";

const LANDSCAPE = "(orientation: landscape) and (max-height: 500px) and (pointer: coarse)";
/** Як телефон стоячи: вужче за 640 px (iPad mini стоячи — 744) і вище, ніж ширше. */
const NARROW = "(max-width: 639px) and (orientation: portrait)";
const DESKTOP = "(hover: hover) and (pointer: fine)";

const media = (query: string) => (typeof window === "undefined" ? null : window.matchMedia(query));

let chosen: SongEditorKind | null = null;
const listeners = new Set<() => void>();

/** Вибрати редактор руками; `null` — знову за екраном. */
export function chooseSongEditor(next: SongEditorKind | null) {
  if (next === chosen) return;
  chosen = next;
  listeners.forEach((fn) => fn());
}

const kindOf = (format: SongFormat): SongEditorKind =>
  format === "akim" ? "akim" : format === "landscape" || format === "desktop" ? "horizontal" : "vertical";

const formatNow = (): SongFormat => {
  if (chosen === "akim") return "akim";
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
