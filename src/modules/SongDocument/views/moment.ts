/**
 * Момент доріжки (`SONG-205`) — акорд, на якому людина зараз у редакторі на
 * нотному стані: під голкою, під курсором чи на початку основного такту, який
 * вона бачить (`editor/staff/useMoment.ts`). За ним пливе віконце пісні над
 * тактами (`place.ts`), Аркуш підсвічує акорд і його склади (`ChordNow`), а
 * сам редактор — такт, з якого вони (`useIsBarNow`).
 *
 * Поза React: такти гортаються й голка йде щокадру, а перемальовують Аркуш
 * лише рядки, у яких акорд змінився.
 */
import { useSyncExternalStore } from "react";
import type { ChordSpot } from "../model";

/** `ln` і `tick` — рядок пісні й тік у ньому, `bar` — такт редактора (його `data-staff-bar`); `spots` — акорд і його склади в символах, за рядками; `playing` — це голка чи такти, поки грає. */
export type Moment = { ln: number; tick: number; bar: string | null; spots: readonly ChordSpot[]; playing: boolean };

let moment: Moment | null = null;
let shown = "null";
const listeners = new Set<() => void>();

export const momentNow = () => moment;

export function setMoment(next: Moment | null) {
  const key = JSON.stringify(next);
  if (key === shown) return;
  [moment, shown] = [next, key];
  listeners.forEach((fn) => fn());
}

export const onMoment = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** Акорд моменту в рядку пісні `ln`; `always` — і тоді, коли не грає. */
export function useMomentIn(ln: number, always: boolean): ChordSpot | null {
  return useSyncExternalStore(onMoment, () => (moment && (always || moment.playing) ? (moment.spots.find((s) => s.ln === ln) ?? null) : null));
}

/** Чи такт `key` (`data-staff-bar`) — той, у якому момент. */
export const useIsBarNow = (key: string) => useSyncExternalStore(onMoment, () => moment?.bar === key);
