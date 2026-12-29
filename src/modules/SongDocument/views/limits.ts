/**
 * Скільки виглядів і як вони стоять — за екраном (`SONG-165`):
 *
 *   телефон         — один (Герман 2026-12-30): другий — лише той, що редактор
 *                     доріжки сам показує над тактами (`SONG-173`)
 *   планшет         — до двох поряд; кожному вужче за 360 px — один над одним
 *   ПК              — до чотирьох в ряд
 */
import { useSyncExternalStore } from "react";

const PHONE_PORTRAIT = "(max-width: 639px) and (orientation: portrait)";
const PHONE_LANDSCAPE = "(orientation: landscape) and (max-height: 500px) and (pointer: coarse)";
const DESKTOP = "(hover: hover) and (pointer: fine)";
/** Найвужчий вигляд поряд з іншим: вужчий стає під сусіда. */
const MIN_SIDE_PX = 360;

export type Limits = { max: number; column: boolean };

const matches = (q: string) => typeof window !== "undefined" && window.matchMedia(q).matches;

export function limitsFor(width: number): Limits {
  if (matches(PHONE_PORTRAIT) || matches(PHONE_LANDSCAPE)) return { max: 1, column: false };
  if (matches(DESKTOP)) return { max: 4, column: false };
  return { max: 2, column: width / 2 < MIN_SIDE_PX };
}

let cached: Limits | null = null;
export const limitsNow = () => {
  const next = limitsFor(typeof window === "undefined" ? 1024 : window.innerWidth);
  if (!cached || cached.max !== next.max || cached.column !== next.column) cached = next;
  return cached;
};
function subscribe(fn: () => void) {
  window.addEventListener("resize", fn);
  return () => window.removeEventListener("resize", fn);
}

export const useLimits = () => useSyncExternalStore(subscribe, limitsNow);
