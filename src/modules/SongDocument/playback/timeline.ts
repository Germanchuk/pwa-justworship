/**
 * Програвання доріжок (ADR-0009) без звуку й DOM: що звучить у рядку і коли.
 *
 * Час — тіки позначок (`TICKS` = 384 на цілу ноту) від початку рядка, як і в
 * клітинок (`timedCells`). Рядок триває свою довжину (`lineTicks`); у
 * порожнього відрізка це такт тиші — грає те, що написано. Порожні рядки й
 * структурні примітки клітинкових доріжок не мають (`SONG-76`), тож і часу
 * не займають.
 *
 * Звучать доріжки, які людина бачить: сховав — не звучить (окремих
 * перемикачів звуку немає).
 */
import * as Y from "yjs";
import { CAJON_ROWS, noteLength, partAt, pianoMidi, pulseTicks, CellKind, CELL_KINDS, layout, lineKind, lineStarts, readMeta, songBars, songLanes, Song, staffColumns, timedCells, TICKS, tonicNote, vocalLines, vocalStepsOf, type BarPart, type ChordBlock, type LineBars, type VocalStep } from "../model";

export type CajonHit = (typeof CAJON_ROWS)[number];

/** Подія рядка: `tick` — від початку рядка. */
export type Hit = { tick: number; lane: string } & (
  /**
   * Нота табів: `length` — записана тривалість (редактор для Акіма, тіки), не
   * довше, ніж до наступної колонки й кінця такту, як на стані, — у такті, що
   * йде крізь кінець рядка (`SONG-174`), і в наступному рядку; немає — ваншот.
   */
  | { kind: "tab"; string: number; fret: number | "x"; length?: number }
  | { kind: "cajon"; hit: CajonHit }
  /** Нота піаніно: `length` — тіки, скільки звучить; 0 — ваншот, як удар. */
  | { kind: "note"; midi: number; length: number }
  /**
   * Нота вокалу — головний голос, гучніший за решту (`PLAY-68`); `key` — її крок у доріжці (`VocalStep`).
   * `open` — ноти ще не вибрали, звучить тоніка (`SONG-201`).
   */
  | { kind: "voice"; midi: number; length: number; key: string; open: boolean }
  /**
   * Акорд звучить до наступного акорду або до кінця такту — і в наступному рядку, як такт іде туди. `tail` — там
   * його продовження: беруть його, лише коли звідти починають слухати.
   */
  | { kind: "chord"; name: string; length: number; tail?: boolean }
);

/**
 * Що звучить у рядку `ln`: довжина й події за часом; `null` — рядок часу не
 * займає. `beats` — тіки долей, у які клацає метроном (`PLAY-71`), — лише в редакторах доріжок.
 */
export type LinePlan = { length: number; hits: Hit[]; beats?: number[] };

export function linePlan(song: Song, ln: number, hidden: readonly string[]): LinePlan | null {
  const l = layout(song)[ln];
  if (!l || lineKind(l) !== "segment") return null;
  const { timeSignature } = readMeta(song.doc);
  const { ticks: length, parts } = songBars(song, timeSignature)[ln];
  if (!length) return null; // рядок без тактів (`SONG-131`)
  const hits: Hit[] = [];
  songLanes(song.doc)
    .filter((lane) => (CELL_KINDS as readonly string[]).includes(lane.kind) && !hidden.includes(lane.id))
    .forEach(({ id, kind }) => {
      const slot = l.line.get(id);
      if (!(slot instanceof Y.Map) || !slot.has("cells")) return;
      if (kind === "tab") {
        // Колонками (`staffColumns`): тривалість ноти — до наступної колонки й кінця такту; паузи не звучать.
        const columns = staffColumns("tab", slot, timeSignature, length);
        return columns.forEach((c, i) => {
          const next = columns[i + 1]?.time ?? Infinity;
          const end = Math.min(next, barEnd(song, id, timeSignature, partAt(parts, c.time)!));
          c.notes.forEach(({ line, value, length: written }) => {
            const fret = value === "x" || value === "X" ? "x" : Number(value);
            if (fret !== "x" && !Number.isFinite(fret)) return;
            hits.push({ tick: c.time, lane: id, kind: "tab", string: line + 1, fret, ...(written ? { length: Math.min(written, end - c.time) } : {}) });
          });
        });
      }
      const cells = timedCells(kind as CellKind, slot as Y.Map<unknown>, timeSignature).filter((c) => c.time < length);
      if (kind === "piano") {
        cells.forEach(({ time, string, value }) => hits.push({ tick: time, lane: id, kind: "note", midi: pianoMidi(string - 1), length: Math.min(noteLength(value), length - time) }));
      } else if (kind === "cajon") {
        cells.forEach(({ time, string }) => {
          const hit = CAJON_ROWS[string - 1];
          if (hit) hits.push({ tick: time, lane: id, kind: "cajon", hit });
        });
      } else {
        const starts = cells.filter((c) => c.value !== "-" && c.value !== ".");
        starts.forEach(({ time, value }, i) => {
          const part = partAt(parts, time)!;
          const end = Math.min(starts[i + 1]?.time ?? Infinity, part.at + part.to - part.from);
          hits.push({ tick: time, lane: id, kind: "chord", name: value, length: end - time });
        });
      }
    });
  return { length, hits: hits.sort((a, b) => a.tick - b.tick) };
}

/**
 * Що звучить у рядку редактора вокалу (`PLAY-68`): ноти складів доріжки `lane`
 * — голосно, акорди рядка — тихо, хоч би хто їх собі сховав. Склад без ноти
 * звучить тонікою: ритм чути ще до мелодії (`SONG-201`).
 */
export function vocalPlan(song: Song, lane: string, ln: number): LinePlan | null {
  const { timeSignature, key } = readMeta(song.doc);
  const bars = songBars(song, timeSignature)[ln];
  if (!bars?.ticks) return null;
  const steps = vocalStepsOf(song.doc, lane);
  const voice = (steps ? sungIn(song, vocalLines(steps), ln, bars.ticks) : []).map((s): Hit => ({
    tick: s.from,
    lane,
    kind: "voice",
    midi: s.midi ?? tonicNote(key),
    length: s.to - s.from,
    key: s.key,
    open: s.midi === null,
  }));
  return withChords(song, ln, voice);
}

/** Що звучить у рядку редактора табів чи кахона (`PLAY-74`): сама доріжка `lane` і під нею — ті самі тихі акорди. */
export function staffPlan(song: Song, lane: string, ln: number): LinePlan | null {
  const others = songLanes(song.doc).flatMap(({ id }) => (id === lane ? [] : [id]));
  const own = linePlan(song, ln, others);
  return own && withChords(song, ln, own.hits);
}

/** До подій рядка `ln` — його акорди, хоч би хто їх собі сховав, і долі для метронома. */
function withChords(song: Song, ln: number, hits: readonly Hit[]): LinePlan {
  const { timeSignature } = readMeta(song.doc);
  const rows = songBars(song, timeSignature);
  const bars = rows[ln];
  const chords = bars.blocks.map((b): Hit => ({ tick: b.from, lane: "chords", kind: "chord", name: soundName(b.name), length: ringsFor(rows, ln, b), ...(b.tail && { tail: true }) }));
  return { length: bars.ticks, hits: [...chords, ...hits].sort((a, b) => a.tick - b.tick), beats: beatsOf(bars.parts, pulseTicks(timeSignature)) };
}

/** Склади, що починаються в рядку `ln`: свої, крім затакту, і затакт наступного (`SONG-200`), — у тіках цього рядка. */
function sungIn(song: Song, lines: readonly VocalStep[][], ln: number, ticks: number): VocalStep[] {
  const starts = lineStarts(song);
  return lines.flatMap((line, k) => line.map((s) => ({ ...s, from: s.from + starts[k] - starts[ln], to: s.to + starts[k] - starts[ln] })).filter((s) => s.from >= 0 && s.from < ticks));
}

/** Скільки тягнеться акорд `block` рядка `ln` — разом із продовженнями в наступних рядках. */
function ringsFor(rows: readonly LineBars[], ln: number, block: ChordBlock): number {
  const length = block.to - block.from;
  const next = block.runs ? rows.findIndex((row, i) => i > ln && row.blocks[0]?.tail) : -1;
  return next < 0 ? length : length + ringsFor(rows, next, rows[next].blocks[0]);
}

/** Під що записують ритм тапами (`SONG-203`): ті самі акорди й долі, без партії — її старий ритм збивав би. */
export function takePlan(song: Song, lane: string, ln: number): LinePlan | null {
  const plan = vocalPlan(song, lane, ln);
  return plan && { ...plan, hits: plan.hits.filter((h) => h.kind !== "voice") };
}

/** Долі рядка — від риски кожного такту, хоч би де в такті рядок починався. */
const beatsOf = (parts: readonly BarPart[], pulse: number) =>
  parts.flatMap(({ at, from, to }) => {
    const first = Math.ceil(from / pulse) * pulse;
    return Array.from({ length: Math.max(0, Math.ceil((to - first) / pulse)) }, (_, i) => at + first + i * pulse - from);
  });

/**
 * План рядка, який починають слухати з тіку `from` (`PLAY-72`): акорд і склад, що
 * тоді вже тягнуться, звучать від нього — інакше до наступного акорду була б тиша.
 */
export const joinedAt = (plan: LinePlan, from: number): LinePlan => ({
  ...plan,
  hits: plan.hits.map((h) =>
    (h.kind === "chord" || h.kind === "voice") && h.tick < from && h.tick + h.length > from ? { ...h, tick: from, length: h.tick + h.length - from } : h,
  ),
});

/** Акорд для синта: українське `H` — це `B`, дужки не звучать. */
export const soundName = (name: string) => name.replace(/[()]/g, "").replace(/(^|\/)H/g, "$1B");

/**
 * Доки звучить остання нота табів частини такту `part` — тік від початку її
 * рядка: до кінця такту, а йде він у наступний рядок — до першої там колонки.
 */
function barEnd(song: Song, lane: string, timeSignature: string, part: BarPart): number {
  const start = part.at - part.from; // де такт почався б, якби весь був у цьому рядку
  for (const next of part.bar.parts.slice(part.bar.parts.indexOf(part) + 1)) {
    const columns = staffColumns("tab", layout(song)[next.ln].line.get(lane), timeSignature, next.at + next.to - next.from);
    const first = columns.find((c) => c.time >= next.at);
    if (first) return start + next.from + first.time - next.at;
  }
  return start + part.bar.ticks;
}

/** Проміжок рядка, що грає: `from…to` — тіки від його початку. */
export type Span = { line: number; from: number; to: number };

/** Наступний рядок після `ln`, що займає час; `null` — пісня скінчилась. */
export function nextLine(song: Song, ln: number, hidden: readonly string[]): Span | null {
  const lines = layout(song).length;
  for (let i = ln + 1; i < lines; i++) {
    const plan = linePlan(song, i, hidden);
    if (plan) return { line: i, from: 0, to: plan.length };
  }
  return null;
}

/**
 * Секунд у тіку: BPM рахує долю розміру (`PLAY-35`) — у `4/4` чверті, у `6/8`
 * вісімки; `percent` — особистий темп програвання.
 */
export function tickSeconds(bpm: number, timeSignature: string, percent: number) {
  const unit = Number(timeSignature.split("/")[1]) || 4;
  return (60 * unit) / (bpm * TICKS * (percent / 100));
}
