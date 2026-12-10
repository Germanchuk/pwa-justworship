/**
 * Автоскрол на моделі рядків (`changes/autoscroll/`, ADR-0012): спільний
 * запис і правила, що з нього випливають. Без DOM і мережі.
 *
 * Позицію ніхто не пересилає щомиті — кожен пристрій сам рахує її зі свого
 * годинника. Рядок триває **свою довжину** (`SONG-93`, Герман 2026-12-09), а
 * не грубі «два такти» v1: довжини лежать у документі пісні, тож у всіх
 * однакові. Годинники пристроїв розходяться на десятки мілісекунд — для
 * позиції в рядках це ніщо.
 */
import { barTicks, layout, lineKind, lineTicks, readMeta, type Song } from "../model";
import { tickSeconds } from "../playback/timeline";

export type AutoscrollRun = {
  /** Рядок старту (номер у моделі): біля центру екрана чи лівого краю смуги того, хто стартував. */
  line: number;
  /** Момент натиску «старт», мс епохи: від нього такт відліку й рахунок. */
  startedAt: number;
  /** Темп і розмір на момент старту: правка під час руху діє з наступного старту (`SCROLL-14`). */
  bpm: number;
  timeSignature: string;
  /** Пристрій, з якого стартували, — йому тінь іншого кольору (`SCROLL-29`). */
  device: string;
  /**
   * Де клацає метроном (`SCROLL-36`): `host` — хост звуку, `device` — пристрій,
   * з якого стартували. Немає — ніде: так виглядає запис клієнта до 2.5.0, у
   * якого клік ще живе в дроні.
   */
  click?: "host" | "device";
};

/** Рядок, що займає час, і його довжина в тіках (`SONG-131`). Порожні рядки, структурні примітки й рядки без тактів часу не займають. */
export type TimedLine = { ln: number; ticks: number };

export function timedLines(song: Song): TimedLine[] {
  const { timeSignature } = readMeta(song.doc);
  return layout(song).flatMap((l, ln) => {
    const ticks = lineKind(l) === "segment" ? lineTicks(l.line, timeSignature) : 0;
    // Рядок без тактів часу не має (`SONG-131`): рух його проскакує, як і порожній.
    return ticks ? [{ ln, ticks }] : [];
  });
}

/**
 * Чи є в пісні рядки, що звучать, хай і без тактів. Жодного — пісня ще не
 * прийшла, і кінця автоскролу з цього не виводять; є, але без тактів
 * (`SONG-131`), — часу вони не займають, і автоскрол одразу скінчився (`SCROLL-10`).
 */
export const hasSegments = (song: Song) => layout(song).some((l) => lineKind(l) === "segment");

export type Phase =
  /** Такт відліку перед рухом (`SCROLL-7`): `left` — скільки долей лишилось, `on` — мітка рядка світиться. */
  | { kind: "count-in"; ln: number; left: number; on: boolean }
  | { kind: "moving"; ln: number }
  /** Позиція пройшла останній рядок — автоскрол скінчився (`SCROLL-10`). */
  | { kind: "ended" };

const tickMs = (run: AutoscrollRun) => tickSeconds(run.bpm, run.timeSignature, 100) * 1000;
const beatsPerBar = (run: AutoscrollRun) => Number(run.timeSignature.split("/")[0]) || 4;

/** Скільки триває такт, мс. */
export const barMs = (run: AutoscrollRun) => barTicks(run.timeSignature) * tickMs(run);

/** Скільки триває доля, мс: та сама, що в такті відліку й у BPM (`PLAY-35`). */
export const beatMs = (run: AutoscrollRun) => barMs(run) / beatsPerBar(run);

/**
 * Точна мить автоскролу — для плавного руху: `at` — номер у `lines`, `tick` —
 * тік у цьому рядку (дробовий); `counting` — іде такт відліку, мить стоїть на
 * початку рядка старту. `null` — позиція пройшла останній рядок.
 */
export type Moment = { at: number; tick: number; counting: { beat: number; left: number; on: boolean } | null };

export function momentAt(run: AutoscrollRun, now: number, lines: TimedLine[]): Moment | null {
  const first = lines.findIndex((t) => t.ln >= run.line);
  if (first < 0) return null;
  // Годинник того, хто стартував, буває трохи попереду мого — тоді в мене ще нуль.
  let t = Math.max(0, now - run.startedAt) / tickMs(run);
  const bar = barTicks(run.timeSignature);
  if (t < bar) {
    const beat = bar / beatsPerBar(run);
    const n = Math.floor(t / beat);
    return { at: first, tick: 0, counting: { beat: n, left: beatsPerBar(run) - n, on: t % beat < beat / 2 } };
  }
  t -= bar;
  for (let i = first; i < lines.length; i++) {
    if (t < lines[i].ticks) return { at: i, tick: t, counting: null };
    t -= lines[i].ticks;
  }
  return null;
}

/** Де автоскрол у момент `now`: такт відліку, далі рядок за рядком — кожен свою довжину. */
export function phaseAt(run: AutoscrollRun, now: number, lines: TimedLine[]): Phase {
  const m = momentAt(run, now, lines);
  if (!m) return { kind: "ended" };
  const ln = lines[m.at].ln;
  return m.counting ? { kind: "count-in", ln, left: m.counting.left, on: m.counting.on } : { kind: "moving", ln };
}

/** Відбиток фази — щоб не будити React, доки нічого видимого не змінилось. */
export const phaseKey = (p: Phase | null) => (!p ? "" : p.kind === "count-in" ? `c${p.ln}:${p.left}:${p.on}` : p.kind === "moving" ? `m${p.ln}` : "e");

/** Той самий запис — щоб не віддавати новий обʼєкт на кожну зміну мапи. */
export const sameRun = (a: AutoscrollRun, b: AutoscrollRun) =>
  a.line === b.line && a.startedAt === b.startedAt && a.bpm === b.bpm && a.timeSignature === b.timeSignature && a.device === b.device && a.click === b.click;

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Запис зі спільної мапи кімнати гурту. Пише його інший пристрій — битий запис означає «автоскролу немає». */
export function parseRun(value: unknown): AutoscrollRun | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!isNumber(v.line) || !isNumber(v.startedAt) || !isNumber(v.bpm) || v.bpm <= 0) return null;
  if (typeof v.timeSignature !== "string" || !/^\d+\/\d+$/.test(v.timeSignature) || typeof v.device !== "string") return null;
  const click = v.click === "host" || v.click === "device" ? v.click : undefined;
  return { line: v.line, startedAt: v.startedAt, bpm: v.bpm, timeSignature: v.timeSignature, device: v.device, ...(click && { click }) };
}
