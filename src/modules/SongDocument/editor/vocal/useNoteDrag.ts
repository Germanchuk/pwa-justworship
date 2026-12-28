/**
 * Нота вокалу мишею, на ПК (`SONG-196`):
 *
 *        ↕ яка нота
 *     ▐свя───┃ ↔ за правий край — скільки тягнеться
 *        ↔ коли починається
 *
 * Одним рухом міняється щось одне — куди повели далі: інакше рух убік збивав би
 * ще й ноту, а рух угору — ритм усього рядка. Пальцем
 * такти гортають, тож на телефоні крок рухають кнопками (`VocalKeypad`).
 *
 * Поки тягнуть, пісня стоїть, а крок видно там, де він стане (`drag`); пишеться
 * він один раз, коли відпустили (`onDrop`). Правка часу розкладає весь рядок і
 * Аркуш під ним (`SONG-192`) — на кожен рух миші це задорого, а гурту ще й зайве.
 */
import { useEffect, useRef, useState, type PointerEvent as Press } from "react";
import { wakeAudio } from "#utils/wakeAudio";
import { nearGrid, type Song, type VocalChange, type VocalStep } from "../../model";
import { sameProps } from "../strip/sameProps";
import { inWindow, rowsOf, type PitchWindow } from "./pitch";

/** Що тягнуть: крок `key` і що в ньому зміниться, коли відпустять. */
export type NoteDrag = VocalChange & { key: string };

/** Менший рух миші — ще клік, px. */
const SLOP_PX = 4;

const same = sameProps<NoteDrag>();

type Options = {
  song: Song;
  stepOf: (key: string) => VocalStep | undefined;
  grid: number;
  range: PitchWindow;
  /** Де стоїть склад, якому ноти ще не вибрали. */
  tonic: number;
  /** Під мишею інша нота. */
  onNote: (midi: number) => void;
  onDrop: (drag: NoteDrag) => void;
};

/** `onPointerDown` — на елемент із тактами: блоки складів він упізнає за `data-syllable`, їхні краї — за `data-edge`. */
export function useNoteDrag({ song, stepOf, grid, range, tonic, onNote, onDrop }: Options) {
  const [drag, setDrag] = useState<NoteDrag | null>(null);
  const stop = useRef<() => void>();
  useEffect(() => () => stop.current?.(), []);

  const onPointerDown = (e: Press<HTMLElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const target = e.target as HTMLElement;
    const block = target.closest<HTMLElement>("[data-syllable]");
    const step = block && stepOf(block.dataset.syllable!);
    if (!step) return;
    // Ноти звучать, поки мишу ведуть, а ввімкнути звук Safari дає лише з натиску.
    wakeAudio().catch((error) => console.warn("vocal drag: audio", error));
    const { clientX, clientY } = e;
    const bar = block.closest<HTMLElement>("[data-ticks]")!;
    const ticksPerPx = Number(bar.dataset.ticks) / bar.clientWidth;
    const rowPx = bar.querySelector("[data-pitch-field]")!.getBoundingClientRect().height / rowsOf(range);
    const edge = target.dataset.edge !== undefined;
    let last: NoteDrag | null = null;

    /** Нота під мишею; склад без ноти дістає її, щойно зійшов з рядка тоніки. */
    const pitchBy = (dy: number): number | null => {
      const midi = inWindow((step.midi ?? tonic) - Math.round(dy / rowPx), range);
      return step.midi === null && midi === tonic ? null : midi;
    };
    const changeBy = (dx: number, dy: number): VocalChange | null => {
      if (edge) return { to: nearGrid(song, step.ln, step.to + dx * ticksPerPx, grid, step.to) };
      if (Math.abs(dx) > Math.abs(dy)) return { from: nearGrid(song, step.ln, step.from + dx * ticksPerPx, grid, step.from) };
      const midi = pitchBy(dy);
      return midi === null ? null : { midi };
    };
    const move = (ev: PointerEvent) => {
      // Кнопку відпустили там, звідки подія не дійшла (системне меню), — протягу вже немає.
      if (!ev.buttons) return end();
      const [dx, dy] = [ev.clientX - clientX, ev.clientY - clientY];
      if (!last && Math.hypot(dx, dy) < SLOP_PX) return;
      const change = changeBy(dx, dy);
      if (!change) return setDrag((last = null));
      const next = { key: step.key, ...change };
      // Миша рухається частіше, ніж переходить на іншу поділку чи півтон, а кожен новий показ перемальовує такти.
      if (last && same(last, next)) return;
      setDrag((last = next));
      if ("midi" in next) onNote(next.midi);
    };
    const up = () => {
      end();
      if (last) onDrop(last);
    };
    // Safari по дорозі виділяє текст, хоч у такті він і не виділяється; сам натиск не гасимо — він забирає фокус з Аркуша.
    const unselect = (ev: Event) => ev.preventDefault();
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("selectstart", unselect);
      setDrag(null);
    };
    stop.current?.();
    stop.current = end;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
    window.addEventListener("selectstart", unselect);
  };

  return { drag, onPointerDown };
}
