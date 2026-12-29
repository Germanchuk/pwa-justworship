/**
 * Такти редакторів доріжок як місце в пісні: проміжки для програвача, такт за
 * тіком рядка, такт згори вигляду й що грати (`SONG-150`). Такт — будь-що з
 * частинами по рядках (`BarPart`): редактори додають до нього своє.
 */
import type { BarPart } from "../../model";
import type { Span } from "../../playback/timeline";
import type { StaffPlan } from "./StaffPlay";

type InSong = { parts: readonly BarPart[] };
const ticksOf = (b: InSong) => b.parts[0].bar.ticks;

/** Проміжки програвача для такту, з тіку `from` у ньому: по одному на рядок. */
const spansOf = (b: InSong, from = 0): Span[] =>
  b.parts.filter((p) => p.to > from).map((p) => ({ line: p.ln, from: p.at + Math.max(0, from - p.from), to: p.at + p.to - p.from }));

/** Такт, у якому тік `tick` рядка `ln`, і тік від його початку. */
export function spotOf<B extends InSong>(bars: readonly B[], ln: number, tick: number): { bar: B; i: number; time: number } | null {
  for (let i = 0; i < bars.length; i++) {
    const p = bars[i].parts.find((x) => x.ln === ln && tick >= x.at && tick < x.at + x.to - x.from);
    if (p) return { bar: bars[i], i, time: p.from + tick - p.at };
  }
  return null;
}

/** Такт, у якому тік `at` від початку пісні, і тік у цьому такті; пісня вже скінчилась — `null`. */
export function barAtTick(bars: readonly InSong[], at: number): { i: number; time: number } | null {
  let time = at;
  for (let i = 0; i < bars.length; i++) {
    const ticks = ticksOf(bars[i]);
    if (time < ticks) return { i, time };
    time -= ticks;
  }
  return null;
}

/**
 * Доля, найближча до тіку `time` такту `i`, — тік від початку пісні (`PLAY-72`).
 * Долі — від риски такту, як лінії сітки; риска наступного такту — теж доля, а
 * за останньою рискою пісні грати вже нічого.
 */
export function nearBeat(bars: readonly InSong[], i: number, time: number, beat: number): number {
  const ticks = ticksOf(bars[i]);
  const start = bars.slice(0, i).reduce((sum, b) => sum + ticksOf(b), 0);
  const near = Math.round(time / beat) * beat;
  if (near < ticks) return start + near;
  return i + 1 < bars.length ? start + ticks : start + (Math.ceil(ticks / beat) - 1) * beat;
}

/**
 * Основний такт вигляду — перший, що здебільшого видно згори: його
 * `data-staff-bar`. Останніх тактів до верху не догорнути, тож на останньому
 * екрані лінія, від якої їх шукаю, з'їжджає до низу, як мітка автоскролу
 * (`SCROLL-2`): догорнув до кінця — це останній. Такти йдуть згори вниз —
 * двійковий пошук.
 */
export function topBar(box: HTMLElement | null): string | null {
  if (!box) return null;
  const max = box.scrollHeight - box.clientHeight;
  const slide = max > 0 ? Math.max(0, 1 - (max - box.scrollTop) / Math.min(max, box.clientHeight)) : 0;
  const bottom = box.getBoundingClientRect().top + slide * box.clientHeight;
  const staves = box.querySelectorAll<HTMLElement>("[data-staff-bar]");
  let [lo, hi] = [0, staves.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const r = staves[mid].getBoundingClientRect();
    if (r.top + r.height / 2 > bottom) hi = mid;
    else lo = mid + 1;
  }
  return staves[Math.min(lo, staves.length - 1)]?.dataset.staffBar ?? null;
}

type From = {
  /** Такт курсора (−1 — курсора немає) і тік у ньому. */
  at: number;
  time: number;
  /** Виділені такти — їх крутить ↻. */
  selected: readonly InSong[];
  /** Без курсора грає такт, з якого читають, — його `data-staff-bar`: згори вигляду чи під міткою вокалу. */
  first: () => string | null;
};

/** Програвання (`SONG-150`): від курсора чи такту, з якого читають; по колу — виділені чи такт, що звучить. */
export function barsPlan(bars: readonly InSong[], { at, time, selected, first }: From): StaffPlan {
  const firstBar = () => {
    const key = first();
    const [ln, from] = (key ?? "").split(":").map(Number);
    return key ? (spotOf(bars, ln, from)?.i ?? -1) : -1;
  };
  return {
    toEnd: () => {
      const i = at >= 0 ? at : Math.max(0, firstBar());
      return bars.slice(i).flatMap((b, k) => spansOf(b, k === 0 && i === at ? time : 0));
    },
    loop: (last) => {
      if (selected.length) return selected.flatMap((b) => spansOf(b));
      const i = last ? (spotOf(bars, last.line, last.from)?.i ?? -1) : at >= 0 ? at : firstBar();
      return bars[i] ? spansOf(bars[i]) : [];
    },
    after: (last) => {
      const s = spotOf(bars, last.line, last.from);
      if (!s) return [];
      // Такт із двох рядків: грає перша частина — решта такту теж попереду.
      return [...spansOf(s.bar, s.time + last.to - last.from), ...bars.slice(s.i + 1).flatMap((b) => spansOf(b))];
    },
  };
}
