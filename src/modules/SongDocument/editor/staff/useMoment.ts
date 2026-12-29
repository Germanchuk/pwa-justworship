/**
 * Де людина зараз у редакторі на нотному стані (`SONG-205`): голка, а не грає —
 * курсор; якщо їх не видно — основний такт вигляду (`topBar`). У правці — завжди,
 * у читанні — лише поки грає. Далі момент живе в `views/moment.ts`.
 */
import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { blockAt, chordOver, layout, readMeta, songBars, type Song } from "../../model";
import { staffSpot } from "../../autoscroll/axes";
import { lanePlayer } from "../../playback/player";
import { usePane } from "../../views/pane";
import { leadPane } from "../../views/place";
import { setMoment } from "../../views/moment";
import { topBar } from "./bars";

type At = { ln: number; tick: number };

export function useMoment(song: Song, scroller: RefObject<HTMLElement | null>, cursor: At | null, canEdit: boolean) {
  const playing = useSyncExternalStore(lanePlayer.listen, lanePlayer.getState) !== "idle";
  const pane = usePane();
  const active = canEdit || playing;

  const update = useRef(() => {});
  update.current = () => {
    const box = scroller.current;
    // Виглядів кілька — момент дає той, якого торкались останнім.
    if (!active || !box || (pane && pane.count > 1 && leadPane() !== pane.pane.id)) return;
    const needle = lanePlayer.needle();
    const [ln, tick] = (topBar(box) ?? "").split(":").map(Number);
    const at = [needle && { ln: needle.line, tick: needle.tick }, cursor].find((p) => p && isSeen(box, p)) ?? { ln, tick };
    const bars = tick === undefined || !layout(song)[at.ln] ? null : songBars(song, readMeta(song.doc).timeSignature)[at.ln];
    if (!bars) return setMoment(null);
    // Поки той самий акорд того самого такту — момент той самий: перемальовується лише з новим.
    setMoment({ ln: at.ln, tick: blockAt(bars, at.tick)?.from ?? 0, bar: staffSpot(box, at.ln, at.tick)?.bar.dataset.staffBar ?? null, spots: chordOver(song, at.ln, at.tick), playing });
  };

  // Курсор, правка, режим — з кожним показом; прокрутка й голка — між ними.
  useEffect(() => update.current());
  useEffect(() => {
    const box = scroller.current;
    if (!active || !box) return;
    const onScroll = () => update.current();
    box.addEventListener("scroll", onScroll, { passive: true });
    let raf = 0;
    const frame = () => {
      update.current();
      raf = requestAnimationFrame(frame);
    };
    if (playing) frame();
    return () => {
      box.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
      setMoment(null);
    };
  }, [active, playing, scroller, song]);
}

/** Чи такт цієї миті здебільшого видно. */
function isSeen(box: HTMLElement, { ln, tick }: At): boolean {
  const bar = staffSpot(box, ln, tick)?.bar.getBoundingClientRect();
  const { top, bottom } = box.getBoundingClientRect();
  const mid = bar ? (bar.top + bar.bottom) / 2 : -Infinity;
  return mid > top && mid < bottom;
}
