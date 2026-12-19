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
  /**
   * Мить кінця пісні за рахунком ініціатора, мс епохи (`SCROLL-10`). Решта
   * гурту стирає запис лише після неї, і то з запасом (`followerStopAt`): так
   * пристрій, що рахує довжини інакше (стара версія, ще не доїхала правка),
   * не зупинить гурт раніше. Немає — запис клієнта до 2.19.0.
   */
  endsAt?: number;
  /**
   * Старт **посеред рядка**, з такту під міткою (`SCROLL-46`): мить, коли
   * почався такт відліку, мс епохи. `startedAt` тоді зсунутий назад на тіки
   * до такту старту — так рух рахується тими самими полями, і клієнт до
   * 2.28.0, що цього поля не знає, після відліку на тому самому такті (а
   * замість відліку бачить попередній такт рядка). Немає — старт з початку
   * рядка чи без відліку.
   */
  countAt?: number;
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
 * Що це за рядки `timedLines` — головні маркери (Y.Map), по одному на кожен.
 * Номер рядка після правки вище зсувається, а маркер лишається тим самим (і
 * в усіх однаковим), тож за ним позиція тримається свого рядка (`reanchor`).
 */
export function timedKeys(song: Song): unknown[] {
  const { timeSignature } = readMeta(song.doc);
  return layout(song).flatMap((l) => (lineKind(l) === "segment" && lineTicks(l.line, timeSignature) ? [l.line] : []));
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

export const tickMs = (run: AutoscrollRun) => tickSeconds(run.bpm, run.timeSignature, 100) * 1000;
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
  const bar = barTicks(run.timeSignature);
  // Такт відліку: від `countAt`, а без нього — від `startedAt`. Мить стоїть на такті старту.
  const countFrom = run.countAt ?? run.startedAt;
  // Годинник того, хто стартував, буває трохи попереду мого — тоді в мене ще нуль.
  const c = Math.max(0, now - countFrom) / tickMs(run);
  if (c < bar) {
    const beat = bar / beatsPerBar(run);
    const n = Math.floor(c / beat);
    const counting = { beat: n, left: beatsPerBar(run) - n, on: c % beat < beat / 2 };
    // Округлено: мс ділення на тіки дає 383,9999 замість 384 — і голка стояла б у кінці попереднього такту.
    let from = Math.round((Math.max(0, countFrom - run.startedAt) / tickMs(run)) * 1000) / 1000;
    for (let i = first; i < lines.length; i++) {
      if (from < lines[i].ticks) return { at: i, tick: from, counting };
      from -= lines[i].ticks;
    }
    return { at: lines.length - 1, tick: 0, counting };
  }
  let t = Math.max(0, now - run.startedAt) / tickMs(run) - bar;
  for (let i = first; i < lines.length; i++) {
    if (t < lines[i].ticks) return { at: i, tick: t, counting: null };
    t -= lines[i].ticks;
  }
  return null;
}

/** Мить, коли позиція пройде останній рядок, мс епохи; `null` — старт за кінцем пісні. */
export function endAt(run: AutoscrollRun, lines: TimedLine[]): number | null {
  const first = lines.findIndex((t) => t.ln >= run.line);
  if (first < 0) return null;
  const ticks = lines.slice(first).reduce((sum, t) => sum + t.ticks, 0);
  return run.startedAt + barMs(run) + ticks * tickMs(run);
}

/** Запис старту з кінцем пісні за моїм рахунком (`endsAt`). */
export function withEnd(run: AutoscrollRun, lines: TimedLine[]): AutoscrollRun {
  const end = endAt(run, lines);
  const next = { ...run };
  delete next.endsAt;
  return end === null ? next : { ...next, endsAt: end };
}

/**
 * Ініціатор погортав (`SCROLL-25`, `SCROLL-26`): позиція — мить `tick` рядка
 * `lines[at]` зараз, далі рахунок звідти в темпі старту, без відліку. Пишеться
 * тими самими полями, тож і старі клієнти бачать ту саму позицію.
 */
export function rebase(run: AutoscrollRun, now: number, at: number, tick: number, lines: TimedLine[]): AutoscrollRun {
  const next: AutoscrollRun = { ...run, line: lines[at].ln, startedAt: now - barMs(run) - tick * tickMs(run) };
  delete next.countAt; // без відліку: рахунок іде звідси одразу
  return withEnd(next, lines);
}

/**
 * Запис старту з такту `tick` рядка `line` (`SCROLL-46`): `at` — мить тапу
 * (з запасом на аудіо), `countIn` — чи грати такт відліку. Посеред рядка
 * `startedAt` зсунутий назад на `tick`, а відлік — від `countAt`.
 */
export function startRun(base: Omit<AutoscrollRun, "line" | "startedAt" | "countAt" | "endsAt">, line: number, tick: number, at: number, countIn: boolean, lines: TimedLine[]): AutoscrollRun {
  const run: AutoscrollRun = { ...base, line, startedAt: at };
  run.startedAt -= tick * tickMs(run);
  if (!countIn) run.startedAt -= barMs(run);
  else if (tick > 0) run.countAt = at;
  return withEnd(run, lines);
}

/** Мить, з якої позиція рушає після відліку (а без відліку — рушила), мс епохи. */
export const motionAt = (run: AutoscrollRun) => (run.countAt ?? run.startedAt) + barMs(run);

/**
 * Мить автоскролу, яку екран зараз тримає на місці миті (`s` — прокрутка):
 * найраніша, для якої екран стояв би так чи далі. Ціль росте з миттю, тож —
 * рядок, де вона переходить `s`, і двійковий пошук тіку в ньому. Прокрутка за
 * кінцем пісні — початок останнього рядка: зайвий жест не закінчує пісню.
 */
export function locate(want: (at: number, tick: number) => number | null, lines: TimedLine[], s: number): { at: number; tick: number } | null {
  for (let at = 0; at < lines.length; at++) {
    const end = want(at, lines[at].ticks);
    if (end === null || end < s - 0.5) continue;
    let [lo, hi] = [0, lines[at].ticks];
    for (let k = 0; k < 24 && hi - lo > 0.5; k++) {
      const mid = (lo + hi) / 2;
      const w = want(at, mid);
      if (w !== null && w < s - 0.5) lo = mid;
      else hi = mid;
    }
    return { at, tick: Math.round(hi) };
  }
  return lines.length ? { at: lines.length - 1, tick: 0 } : null;
}

/** Рядки, що звучать, і їхні маркери — знімок пісні на одну ревізію. */
export type Timed = { lines: TimedLine[]; keys: unknown[] };

/**
 * Пісню поправили, поки автоскрол іде (`SCROLL-44`): позиція лишається на тому
 * самому рядку й тій самій миті в ньому, хоч би що змінилось — довжини рядків,
 * що вже минули, рядки, вставлені чи видалені вище. Інакше рахунок від
 * `line` і `startedAt` перескочив би: додали такт у рядок, що минув, — гурт
 * відкотився б на такт назад. Рядок, на якому позиція, видалили чи лишили без
 * тактів — позиція на початку наступного, що лишився. Повертає новий запис
 * (той самий за полями, тож і старі клієнти бачать нову позицію) або `null`,
 * якщо нічого не змінилось.
 */
export function reanchor(run: AutoscrollRun, now: number, was: Timed, is: Timed): AutoscrollRun | null {
  const m = momentAt(run, now, was.lines);
  const find = (from: number) => {
    for (let i = from; i < was.keys.length; i++) {
      const j = is.keys.indexOf(was.keys[i]);
      if (j >= 0) return { j, same: i === from };
    }
    return null;
  };
  if (!m) return null;
  const hit = find(m.at);
  if (!hit) return null; // далі нічого не лишилось — кінець рахує ініціатор, як і досі
  let next: AutoscrollRun;
  if (m.counting) {
    // Такт відліку: старт — з того самого рядка, рахунок не чіпаю.
    next = withEnd({ ...run, line: is.lines[hit.j].ln }, is.lines);
  } else {
    const tick = hit.same ? Math.min(m.tick, Math.max(0, is.lines[hit.j].ticks - 1)) : 0;
    next = rebase(run, now, hit.j, tick, is.lines);
  }
  // Позиція за новими рядками й так та сама — лишаю запис, хіба що зсунувся кінець.
  const now2 = momentAt(run, now, is.lines);
  const same = now2 && now2.at === hit.j && (m.counting ? !!now2.counting : !now2.counting && Math.abs(now2.tick - (hit.same ? m.tick : 0)) < 1);
  const endMoved = run.endsAt !== undefined && Math.abs((withEnd(run, is.lines).endsAt ?? 0) - run.endsAt) > tickMs(run);
  if (same) return endMoved ? withEnd(run, is.lines) : null;
  return next;
}

/** Скільки тактів після кінця за рахунком ініціатора решта гурту ще чекає, перш ніж стерти запис сама. */
export const LINGER_BARS = 4;

/**
 * Коли стерти запис тому, хто **не** стартував: ініціатор стирає його сам на
 * кінці пісні, решта — лише якщо він пішов (`SCROLL-10`). До 2.19.0 стирав
 * кожен за своїм рахунком — і на репетиції 10.12 пристрій зі старою версією,
 * де рядки коротші, зупинив автоскрол усім задовго до кінця (JUS-60).
 */
export function followerStopAt(run: AutoscrollRun, lines: TimedLine[]): number | null {
  const end = run.endsAt ?? endAt(run, lines);
  return end === null ? null : end + LINGER_BARS * barMs(run);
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
  a.line === b.line && a.startedAt === b.startedAt && a.bpm === b.bpm && a.timeSignature === b.timeSignature && a.device === b.device && a.click === b.click && a.endsAt === b.endsAt && a.countAt === b.countAt;

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Запис зі спільної мапи кімнати гурту. Пише його інший пристрій — битий запис означає «автоскролу немає». */
export function parseRun(value: unknown): AutoscrollRun | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!isNumber(v.line) || !isNumber(v.startedAt) || !isNumber(v.bpm) || v.bpm <= 0) return null;
  if (typeof v.timeSignature !== "string" || !/^\d+\/\d+$/.test(v.timeSignature) || typeof v.device !== "string") return null;
  const click = v.click === "host" || v.click === "device" ? v.click : undefined;
  const endsAt = isNumber(v.endsAt) ? v.endsAt : undefined;
  const countAt = isNumber(v.countAt) ? v.countAt : undefined;
  return {
    line: v.line,
    startedAt: v.startedAt,
    bpm: v.bpm,
    timeSignature: v.timeSignature,
    device: v.device,
    ...(click && { click }),
    ...(endsAt !== undefined && { endsAt }),
    ...(countAt !== undefined && { countAt }),
  };
}
