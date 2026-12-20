/**
 * Формат пісні у вигляді. За замовчуванням — за екраном (`SONG-97`), у такому порядку:
 *
 * - `landscape` — телефон лежачи: смуга на весь екран (`strip/StripSong`).
 *   Низький екран у ландшафті й палець, а не миша: планшет і ноутбук із
 *   низьким вікном сюди не потрапляють.
 * - `phone` — **вузький вигляд** (як телефон стоячи), хоч би який пристрій:
 *   редактор Slate, але простий — лише слова й акорди. Вузький рахується за
 *   шириною вигляду, а не вікна (зміна `song-views`): Аркуш у вузькому вигляді
 *   поряд з іншим — теж простий.
 * - `desktop` — ПК (миша): той самий горизонтальний редактор, що лежачи
 *   (`strip/StripSong`, `SONG-120`).
 * - `tablet` — решта (планшет): редактор Slate з усіма доріжками.
 *
 * Редактор можна вибрати й руками: «⋯» → «Редактор» (`SONG-124`), а коли
 * виглядів кілька — у шапці вигляду (`SONG-166`). Що вибрано й що пристрій
 * пам'ятає — у розкладці (`views/layout.ts`). Вибір міняє лише те, ЯКИЙ
 * редактор; яким із двох його видів показати, вирішують ті самі правила
 * екрана: горизонтальний — миша чи дотик (`desktop` / `landscape`),
 * вертикальний — вузький вигляд чи ні (`phone` / `tablet`).
 *
 * - `lane` — **редактор доріжки на нотному стані**: табів (`SONG-135`) чи
 *   ударних (`SONG-155`) — за видом доріжки. Лише з вибору, за екраном не
 *   вибирається ніколи.
 */
import { useSyncExternalStore } from "react";
import { choosePaneEditor, getPanes, subscribeLayout, type Pane, type SongEditorKind } from "../views/layout";
import { usePane } from "../views/pane";
import { leadPane } from "../views/place";

export type { SongEditorKind } from "../views/layout";
export type SongFormat = "landscape" | "desktop" | "tablet" | "phone" | "lane";

const LANDSCAPE = "(orientation: landscape) and (max-height: 500px) and (pointer: coarse)";
/** Як телефон стоячи: вужче за 640 px (iPad mini стоячи — 744) і вище, ніж ширше. */
export const NARROW = "(max-width: 639px) and (orientation: portrait)";
const DESKTOP = "(hover: hover) and (pointer: fine)";

const media = (query: string) => (typeof window === "undefined" ? null : window.matchMedia(query));
const matches = (query: string) => !!media(query)?.matches;

export const kindOf = (format: SongFormat): SongEditorKind =>
  format === "lane" ? "lane" : format === "landscape" || format === "desktop" ? "horizontal" : "vertical";

/** Формат редактора `kind` (`null` — за екраном) у вигляді, вузькому чи ні. */
export function formatOf(kind: SongEditorKind | null, narrow: boolean): SongFormat {
  if (kind === "lane") return "lane";
  const byScreen: SongFormat = matches(LANDSCAPE) ? "landscape" : narrow ? "phone" : matches(DESKTOP) ? "desktop" : "tablet";
  if (!kind || kind === kindOf(byScreen)) return byScreen;
  if (kind === "horizontal") return matches(DESKTOP) ? "desktop" : "landscape";
  return narrow ? "phone" : "tablet";
}

/** Вигляд, до якого звертається «⋯» поза шапкою вигляду: той, якого торкались останнім, чи перший. */
export const targetPane = (): Pane => {
  const panes = getPanes();
  const lead = leadPane();
  return panes.find((p) => p.id === lead) ?? panes[0];
};

function subscribe(fn: () => void) {
  const all = [media(LANDSCAPE), media(NARROW), media(DESKTOP)];
  all.forEach((m) => m?.addEventListener("change", fn));
  const off = subscribeLayout(fn);
  return () => {
    all.forEach((m) => m?.removeEventListener("change", fn));
    off();
  };
}

/** Формат цього вигляду; поза виглядом — вигляду, до якого звертається «⋯». */
export function useSongFormat(): SongFormat {
  const pane = usePane();
  return useSyncExternalStore(subscribe, () => (pane ? formatOf(pane.pane.kind, pane.narrow) : formatOf(targetPane().kind, matches(NARROW))));
}

/** Який редактор зараз показано — для перемикача в «⋯». */
export const useSongEditorKind = () => kindOf(useSongFormat());

/** Доріжка, вибрана для редактора `lane`; `null` — перша доріжка табів у пісні. */
export function useChosenLane(): string | null {
  const pane = usePane();
  return useSyncExternalStore(subscribe, () => (pane ? pane.pane.lane : targetPane().lane));
}

/** Вибрати редактор руками (для `lane` — ще й доріжку) вигляду, до якого звертається «⋯»; `null` — знову за екраном. */
export function chooseSongEditor(next: SongEditorKind | null, lane: string | null = null, paneId?: string) {
  choosePaneEditor(paneId ?? targetPane().id, next, lane);
}
