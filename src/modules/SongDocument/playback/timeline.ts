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
import { transposeChordTextForCapo } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/transposeChords";
import type { SongKeyValue } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/model";
import { CAJON_ROWS, noteLength, partAt, pianoMidi, pulseTicks, CellKind, CELL_KINDS, layout, lineKind, lineStarts, readMeta, songBars, songLanes, Song, staffColumns, timedCells, TICKS, vocalLines, vocalStepsOf, isStroke, type BarPart, type ChordBlock, type LineBars, type TimedCell, type VocalStep } from "../model";
import { chordPitches, soundName } from "./chordPitches";
import { guitarChord, OPEN_STRINGS } from "./guitarChord";

export type CajonHit = (typeof CAJON_ROWS)[number];
/** Удар гітариста по всіх струнах: униз, угору, глухий. */
export type GuitarStroke = "down" | "up" | "mute";
/** Що робить його правиця: удар чи щипок струни. */
export type GuitarPlay = GuitarStroke | "pluck";

/** Подія рядка: `tick` — від початку рядка. */
export type Hit = { tick: number; lane: string } & (
  /**
   * Нота табів: `length` — записана тривалість (редактор для Акіма, тіки), не
   * довше, ніж до наступної колонки й кінця такту, як на стані, — у такті, що
   * йде крізь кінець рядка (`SONG-174`), і в наступному рядку; немає — ваншот.
   */
  | { kind: "tab"; string: number; fret: number | "x"; length?: number }
  | { kind: "cajon"; hit: CajonHit }
  /** Ліва рука гітари з цього тіку тримає акорд `chord`; `null` — жодного: струни мовчать. */
  | { kind: "hand"; chord: string | null }
  /** Правиця гітари (`PLAY-75`): `notes` — струни (з 1) і висоти в порядку, як рука їх зачіпає; без акорду їх немає. */
  | { kind: "guitar"; play: GuitarPlay; notes: { string: number; midi: number }[] }
  /** Нота піаніно: `length` — тіки, скільки звучить; 0 — ваншот, як удар. */
  | { kind: "note"; midi: number; length: number }
  /**
   * Нота вокалу — головний голос, гучніший за решту (`PLAY-68`); `key` — її крок у доріжці (`VocalStep`).
   * Ноти ще не вибрали (`midi` — `null`) — стук на початку складу (`SONG-201`); `back` — інший голос пісні, тихіше за відкритий (`PLAY-76`).
   */
  | { kind: "voice"; midi: number | null; length: number; key: string; back?: true }
  /**
   * Акорд звучить до наступного акорду або до кінця такту — і в наступному рядку, як такт іде туди. `tail` — там
   * його продовження: беруть його, лише коли звідти починають слухати.
   */
  | { kind: "chord"; name: string; length: number; tail?: boolean }
);

/**
 * Що звучить у рядку `ln`: довжина й події за часом; `null` — рядок часу не
 * займає. `beats` — тіки долей, у які клацає метроном (`PLAY-71`), — лише в редакторах доріжок.
 * `capo` — каподастр гітари (`SONG-211`).
 */
export type LinePlan = { length: number; hits: Hit[]; beats?: number[] };

export function linePlan(song: Song, ln: number, hidden: readonly string[], capo = 0): LinePlan | null {
  const l = layout(song)[ln];
  if (!l || lineKind(l) !== "segment") return null;
  const { timeSignature, key } = readMeta(song.doc);
  const { ticks: length, parts, blocks } = songBars(song, timeSignature)[ln];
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
      } else if (kind === "guitar") {
        const hands = blocks.map((b) => ({ ...b, ...inHand(b.name, key, capo) }));
        hits.push(...guitarHits(id, cells, hands, parts));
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
 * Акорд `name` у руці гітариста (`SONG-211`): з каподастром `capo` — той, що
 * показує Аркуш (`shown`), а `lift` — на скільки півтонів вище він тоді звучить.
 * Півтони — за самими акордами: чого Аркуш не транспонує (`H`, дужки), те й
 * звучить, як записано.
 */
export function inHand(name: string, key: string, capo: number) {
  const shown = transposeChordTextForCapo(name, key as SongKeyValue, capo);
  const [real, taken] = [name, shown].map((n) => chordPitches(soundName(n))?.bass ?? 0);
  return { shown, lift: (((real - taken) % 12) + 12) % 12, chord: guitarChord(shown) };
}

/** Струни, що їх зачіпає удар догори: рука йде від тонких і до товстих не дістає. */
const UP_STRINGS = 4;
/** Удари — лінії доріжки після шести струн (`GUITAR_ROWS`). */
const STROKES: readonly GuitarStroke[] = ["down", "up", "mute"];

/**
 * Гітара в рядку (`PLAY-75`): `cells` доріжки кажуть, що робить правиця, акорди
 * рядка `hands` — які струни й на якому ладі тримає ліва. Акорду в цю мить
 * немає — звучить лише глухий удар.
 */
function guitarHits(lane: string, cells: readonly TimedCell[], hands: readonly (ChordBlock & ReturnType<typeof inHand>)[], parts: readonly BarPart[]): Hit[] {
  const handAt = (tick: number) => hands.find((h) => tick >= h.from && tick < h.to);
  const end = Math.max(...parts.map((p) => p.at + p.to - p.from));
  const changes = new Set([...parts.map((p) => p.at), ...hands.flatMap((h) => [h.from, h.to])].filter((tick) => tick < end));
  const hits: Hit[] = Array.from(changes, (tick) => ({ tick, lane, kind: "hand", chord: handAt(tick)?.name ?? null }));

  const byTick = new Map<number, number[]>();
  cells.forEach(({ time, string }) => byTick.set(time, [...(byTick.get(time) ?? []), string - 1]));
  byTick.forEach((rows, tick) => {
    const { chord, lift } = handAt(tick) ?? { chord: null, lift: 0 };
    const sound = (string: number, fret: number) => ({ string: string + 1, midi: OPEN_STRINGS[string] + lift + fret });
    // Удар і щипки в одній клітинці могли записати двоє одночасно: правиця одна, тож це удар.
    const struck = rows.find(isStroke);
    if (struck === undefined) {
      if (chord) hits.push({ tick, lane, kind: "guitar", play: "pluck", notes: rows.map((row) => sound(row, chord.plucks[row])) });
      return;
    }
    const stroke: GuitarStroke | undefined = STROKES[struck - OPEN_STRINGS.length]; // удар з новішої версії ця не знає
    const strung = chord ? chord.frets.flatMap((fret, string) => (fret === null ? [] : [sound(string, fret)])) : [];
    const notes = stroke === "up" ? strung.slice(0, UP_STRINGS) : [...strung].reverse();
    if (stroke === "mute" || (stroke && notes.length)) hits.push({ tick, lane, kind: "guitar", play: stroke, notes });
  });
  return hits;
}

/**
 * Що звучить у рядку редактора вокалу (`PLAY-68`): ноти складів доріжки `lane`
 * — голосно, інші голоси пісні тихіше (`PLAY-76`), акорди рядка — тихо, хоч би
 * хто їх собі сховав. Склад без ноти відстукує: ритм чути ще до мелодії
 * (`SONG-201`), а в інших голосах мовчить.
 */
export function vocalPlan(song: Song, lane: string, ln: number): LinePlan | null {
  const bars = songBars(song, readMeta(song.doc).timeSignature)[ln];
  if (!bars?.ticks) return null;
  const voices = songLanes(song.doc)
    .filter((l) => l.kind === "vocal")
    .flatMap(({ id }) =>
      sungIn(song, vocalLines(vocalStepsOf(song.doc, id)!), ln, bars.ticks)
        .filter((s) => (id === lane ? !s.silent : s.midi !== null))
        .map((s): Hit => ({
          tick: s.from,
          lane: id,
          kind: "voice",
          midi: s.midi,
          length: s.to - s.from,
          key: s.key,
          ...(id !== lane && { back: true }),
        })),
    );
  return withChords(song, ln, voices);
}

/**
 * Що звучить у рядку редактора табів, кахона чи гітари: сама доріжка `lane` і
 * під нею — ті самі тихі акорди (`PLAY-74`). Гітара акорди веде сама, тож рояля
 * під нею немає (`PLAY-75`).
 */
export function staffPlan(song: Song, lane: string, ln: number, capo = 0): LinePlan | null {
  const lanes = songLanes(song.doc);
  const own = linePlan(song, ln, lanes.flatMap(({ id }) => (id === lane ? [] : [id])), capo);
  if (!own) return null;
  const plan = withChords(song, ln, own.hits);
  return lanes.some((l) => l.id === lane && l.kind === "guitar") ? { ...plan, hits: own.hits } : plan;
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
 * Стук складу без ноти вже минув: удруге, посеред складу, він збив би ритм.
 */
export const joinedAt = (plan: LinePlan, from: number): LinePlan => ({
  ...plan,
  hits: plan.hits.map((h) =>
    (h.kind === "chord" || (h.kind === "voice" && h.midi !== null)) && h.tick < from && h.tick + h.length > from ? { ...h, tick: from, length: h.tick + h.length - from } : h,
  ),
});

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
