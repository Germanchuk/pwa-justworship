/**
 * Нота вокалу, що звучить зараз, — для підсвітки складу в редакторі вокалу й на
 * Аркуші (`PLAY-70`). Поки програвач грає, дивиться на нього раз на кадр, а
 * перемальовує лише тоді, коли нота змінилась.
 */
import { useSyncExternalStore } from "react";
import { lanePlayer, type Voice } from "./player";

let voice: Voice | null = null;
let raf = 0;
const listeners = new Set<() => void>();

function frame() {
  raf = lanePlayer.getState() === "idle" ? 0 : requestAnimationFrame(frame);
  const next = lanePlayer.voice();
  if (next === voice) return;
  voice = next;
  listeners.forEach((fn) => fn());
}

lanePlayer.listen(() => void (raf || frame()));

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export const useVoiceNow = () => useSyncExternalStore(subscribe, () => voice);
