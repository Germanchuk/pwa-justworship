/**
 * Розмір кроку смуги — ширина однієї комірки сітки на екрані (`SONG-123`).
 * Сітка (`readZoom`) каже, скільки комірок у такті й до чого прилипають
 * задуми; розмір кроку — скільки місця займає кожна. Тож 1/16 буває і
 * дрібною, і широкою (Герман 2026-12-08).
 *
 * Це питання екрана, а не пісні: розмір — на пристрої (`localStorage`), один
 * на всі пісні; документ пісні від нього не залежить.
 *
 * Поки лише для таймлайну й задумів: клітинкові доріжки (таби, кахон,
 * піаніно — прототипи) лишаються на `STEP_PX`.
 */
import { useSyncExternalStore } from "react";
import { STEP_PX } from "../elements/stepGeometry";

/** Розміри кроку, px — від найдрібнішого; останній — як було завжди (`STEP_PX`). */
export const STEP_SIZES = [4, 8, 12, STEP_PX] as const;
export const STEP_SIZE_NAMES: Record<number, string> = { 4: "малюсінький", 8: "малий", 12: "середній", [STEP_PX]: "великий" };

const KEY = "jw.stepPx";
const listeners = new Set<() => void>();

export function readStepPx(): number {
  const px = Number(localStorage.getItem(KEY));
  return (STEP_SIZES as readonly number[]).includes(px) ? px : STEP_PX;
}

export function writeStepPx(px: number) {
  localStorage.setItem(KEY, String(px));
  listeners.forEach((fn) => fn());
}

/** Підписка: зміна тут і в іншій вкладці (`storage`). */
function listen(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}

/** Розмір кроку на цьому пристрої — і перемальовує, коли його змінили. */
export const useStepPx = () => useSyncExternalStore(listen, readStepPx);
