/**
 * Стенд для тестів: два учасники з копіями моделі пісні в Yjs і «мережа»
 * між ними, яку можна вимкнути (у застосунку документи синхронізує Hocuspocus).
 */
import * as Y from "yjs";
import { appendLines, eighthsPerBar, layout, LineInit, replaceIn, Song, songOf } from "../model";

export type Peer = Song;

/** Два учасники з однаковою піснею; `unlink()`/`link()` — мережа. */
export function makePair(seed: LineInit[]) {
  const a = new Y.Doc();
  const b = new Y.Doc();
  let online = true;
  const queueAB: Uint8Array[] = [];
  const queueBA: Uint8Array[] = [];
  a.on("update", (u: Uint8Array, origin: unknown) => {
    if (origin === "net") return;
    if (online) Y.applyUpdate(b, u, "net");
    else queueAB.push(u);
  });
  b.on("update", (u: Uint8Array, origin: unknown) => {
    if (origin === "net") return;
    if (online) Y.applyUpdate(a, u, "net");
    else queueBA.push(u);
  });
  const A = songOf(a);
  const B = songOf(b);
  a.transact(() => appendLines(A, seed), "seed");

  return {
    A,
    B,
    get online() {
      return online;
    },
    get queued() {
      return queueAB.length + queueBA.length;
    },
    unlink() {
      online = false;
    },
    link() {
      online = true;
      queueAB.splice(0).forEach((u) => Y.applyUpdate(b, u, "net"));
      queueBA.splice(0).forEach((u) => Y.applyUpdate(a, u, "net"));
    },
  };
}

export type Pair = ReturnType<typeof makePair>;

/** Правка моделі «ззовні» (сценарій, чужа дія) — одна транзакція. */
export const change = (song: Song, fn: () => void) => song.doc.transact(fn, "scenario");

/** Документ рядками пісні «акорди / слова» — для тестів і панелі стану. */
export const docLines = (song: Song) => layout(song).map((l) => `${l.chords} / ${l.words}`);

/**
 * Рядок акордів на `eighths` вісімок у розмірі `ts` (довжину рядку дають такти
 * акордів, `SONG-131`): повні такти `| C |`, залишок — такт на вісімках,
 * вкорочений `!`. Нуль — акорд без тактів.
 */
export function barsText(eighths: number, ts = "4/4"): string {
  const per = eighthsPerBar(ts);
  const [full, rest] = [Math.floor(eighths / per), eighths % per];
  const bars = Array.from({ length: full }, () => "C");
  if (rest) bars.push(["C", ...Array(rest - 1).fill("."), ...Array(per - rest).fill("!")].join(" "));
  return bars.length ? `| ${bars.join(" | ")} |` : "C";
}

/** Довжина рядка пісні `ln` — його тактами акордів; рядок мусить мати рядок акордів. */
export function setBars(song: Song, ln: number, eighths: number, ts = "4/4") {
  const { first, chords } = layout(song)[ln];
  if (!chords) throw new Error(`рядок ${ln} без акордів`);
  change(song, () => replaceIn(song, first, barsText(eighths, ts)));
}
