/**
 * Вигляд пісні для редактора всередині (ADR-0025): який він, де його коробка
 * прокрутки, чиїми очима й якого розміру. Редактор бере це звідси, а не з
 * вікна чи сховищ модуля — тож двоє однакових редакторів поряд не плутають
 * своїх рядків.
 */
import { createContext, useCallback, useContext, useMemo, type RefObject } from "react";
import { useNotesViewers } from "#modules/SingleSong/redux/selectors";
import type { Where } from "../autoscroll/axes";
import { setPaneViewers, type Pane } from "./layout";

/** Розмір вигляду (`SONG-173`): увесь, пів екрана над табами (читання) чи рядок (правка). */
export type PaneSize = "full" | "half" | "row";

export type PaneCtx = {
  pane: Pane;
  /** Скільки виглядів на екрані: один — шапки вигляду немає (`SONG-164`). */
  count: number;
  size: PaneSize;
  /** Вузький, як телефон стоячи: Аркуш у ньому простий (`SONG-97`) — за шириною вигляду, а не вікна. */
  narrow: boolean;
  /** Вигляд над редактором табів чи кахона (`SONG-173`): лише показ. */
  companion: boolean;
  /** Коробка прокрутки вигляду: редактор ставить її `ref` на свій елемент, що гортається. */
  scroller: RefObject<HTMLElement | null>;
  setScroller: (el: HTMLElement | null, where: Where) => void;
};

export const PaneContext = createContext<PaneCtx | null>(null);
export const usePane = () => useContext(PaneContext);

/**
 * `ref` для елемента, що гортається в редакторі, — він і є коробкою вигляду
 * (`data-pane-box`); куди гортається, каже теж редактор (`where`). Поза
 * виглядом — нічого (старі місця, статичний показ).
 */
export function usePaneScroller(where: Where): (el: HTMLElement | null) => void {
  const pane = usePane();
  const setScroller = pane?.setScroller;
  return useCallback((el: HTMLElement | null) => setScroller?.(el, where), [setScroller, where]);
}

/** Чиїми очима дивиться цей вигляд (`SONG-169`): свій вибір вигляду чи спільний з «⋯». */
export function usePaneViewers(): string[] {
  const shared = useNotesViewers();
  const own = usePane()?.pane.viewers ?? null;
  const key = own?.join("\n");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => own ?? shared, [key, shared]);
}

/** Змінити, чиїми очима дивиться вигляд; поки вигляд один — це спільний вибір (`setShared`). */
export function usePaneViewersSetter(setShared: (nicks: string[]) => void): (nicks: string[]) => void {
  const pane = usePane();
  const id = pane && pane.count > 1 ? pane.pane.id : null;
  return useCallback((nicks: string[]) => (id ? setPaneViewers(id, nicks) : setShared(nicks)), [id, setShared]);
}
