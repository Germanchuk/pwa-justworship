/**
 * Скопійована партія вокалу (`SONG-215`, ADR-0049): склади зони — їхні ноти, час,
 * розспіви й мовчання. Слів тут немає, лише літери, щоб упізнати ті самі.
 *
 *   зона → частини пісні → рядки → склади
 *
 * Вставка йде тим самим порядком: частина в частину, рядок у рядок, склад у
 * склад. Частини парують, лише коли й скопійоване, і місце вставки починаються
 * з початку частини; інакше кілька частин — просто рядки поспіль. Слова ті самі —
 * вони дістають і той самий поділ на склади, а розбивка на рядки вже нічого не
 * важить. Кожен рядок стає в найближчий до себе такт — у те саме місце такту, що
 * й у скопійованому. Час пише той самий шлях, що й запис тапами (`placeTaps`),
 * тож Аркуш розсувається, як від правки руками.
 */
import { songBars } from "./bars";
import { readMeta } from "./meta";
import { layout, lineKind } from "./read";
import { songOf, type Song } from "./song";
import { divideLine, sungLines } from "./sung";
import { lineStarts, placeTaps, sungTimes, type SungStep } from "./sungTime";
import { APOSTROPHE, wordsOf } from "./syllables";
import { syllableOf, vocalLines, writeSyllable, type SyllableNote, type VocalSteps } from "./vocal";

/** Склад зони: `at` — тіки від риски такту, у якому починається його рядок; `len` — скільки тягнеться. */
type ClipStep = { at: number; len: number; notes: SyllableNote[] };
/** Літера: з пробілом попереду — перша у слові; `starts` — з неї починається склад. */
type Letter = { ln: number; at: number; text: string; starts: boolean };
type ClipLine = { steps: ClipStep[]; letters: Letter[] };
/** `fromStart` — перший склад починає свою частину. */
export type VocalClip = { parts: ClipLine[][]; fromStart: boolean };

/** Скільки складів скопійовано. */
export const clipSize = ({ parts }: VocalClip) => parts.flat().reduce((sum, line) => sum + line.steps.length, 0);

/** Котра частина пісні кожен її рядок: нову відкриває структурна примітка. */
export function partsOf(song: Song): number[] {
  let part = 0;
  return layout(song).map((line) => (lineKind(line) === "note" ? ++part : part));
}

/** Чи складом `key` починається частина пісні. */
function startsPart(song: Song, key: string): boolean {
  const [parts, times] = [partsOf(song), sungTimes(song)];
  const ln = times.findIndex((line) => line[0]?.key === key);
  return ln >= 0 && !times.some((line, k) => k < ln && line.length > 0 && parts[k] === parts[ln]);
}

/** Риски тактів, тіки пісні. */
const barLines = (song: Song) => {
  const starts = lineStarts(song);
  return songBars(song, readMeta(song.doc).timeSignature).flatMap(({ parts }, ln) => parts.map((p) => starts[ln] + p.at - p.from));
};

const APOSTROPHES = new RegExp(`[${APOSTROPHE}]`, "gu");
/** Літери рядка `ln` від складу `first` до складу `last` (номери в рядку). */
function lettersOf(song: Song, ln: number, first: number, last: number): Letter[] {
  const { words, steps } = sungLines(song)[ln];
  const starts = new Set(steps.map((s) => s.from));
  return wordsOf(words)
    .flatMap(({ cells }) => cells.map((c, i) => ({ ln, at: c.at, text: (i ? "" : " ") + c.text.toLowerCase().replace(APOSTROPHES, "'"), starts: starts.has(c.at) })))
    .filter((l) => l.at >= steps[first].from && l.at < steps[last].to);
}

/** Рядки за частинами; `lines` — по порядку пісні. */
function byPart<T extends { ln: number }>(song: Song, lines: readonly T[]): T[][] {
  const parts = partsOf(song);
  const out = new Map<number, T[]>();
  lines.forEach((l) => out.set(parts[l.ln], [...(out.get(parts[l.ln]) ?? []), l]));
  return [...out.values()];
}

/** Скопіювати склади `keys` доріжки. */
export function copyVocal(steps: VocalSteps, keys: ReadonlySet<string>): VocalClip {
  const song = songOf(steps.doc!);
  const [starts, bars, times] = [lineStarts(song), barLines(song), sungTimes(song)];
  const lines = vocalLines(steps).flatMap((line, ln) => {
    const own = times[ln].flatMap((s, i) => (keys.has(s.key) ? [i] : []));
    if (!own.length) return [];
    const bar = bars.filter((b) => b <= starts[ln] + times[ln][own[0]].from).pop() ?? 0;
    return {
      ln,
      letters: lettersOf(song, ln, own[0], own[own.length - 1]),
      steps: own.map((i): ClipStep => {
        const { key, from, to } = times[ln][i];
        const notes = line.filter((s) => syllableOf(s.key) === key).map(({ from: t, midi, silent }) => ({ at: t - from, midi, silent }));
        return { at: starts[ln] + from - bar, len: to - from, notes };
      }),
    };
  });
  const first = times.flat().find((s) => keys.has(s.key));
  return { parts: byPart(song, lines).map((part) => part.map(({ steps, letters }) => ({ steps, letters }))), fromStart: !!first && startsPart(song, first.key) };
}

/** Куди вставляють: рядки слів у тактах від складу `key` до кінця пісні, за частинами. `null` — такого складу немає. */
function linesFrom(song: Song, key: string): { ln: number; first: number }[][] | null {
  const times = sungTimes(song);
  const start = times.findIndex((line) => line.some((s) => s.key === key));
  if (start < 0) return null;
  return byPart(
    song,
    times.flatMap((line, ln) => (ln < start || !line.length ? [] : [{ ln, first: ln === start ? line.findIndex((s) => s.key === key) : 0 }])),
  );
}

/** Слова ті самі — ділять їх так само, як у скопійованому. Повертає, чи ті самі. */
function divideAs(song: Song, from: readonly Letter[], lines: readonly { ln: number; first: number }[]): boolean {
  const here = lines.flatMap(({ ln, first }) => lettersOf(song, ln, first, sungLines(song)[ln].steps.length - 1));
  if (!from.length || from.some((l, i) => l.text !== here[i]?.text)) return false;
  lines.forEach(({ ln }) => {
    const own = here.slice(0, from.length).flatMap((l, i) => (l.ln === ln ? [{ at: l.at, border: from[i].starts && !l.text.startsWith(" ") }] : []));
    if (own.length) divideLine(song, ln, own.filter((l) => l.border).map((l) => l.at), own[0].at, own[own.length - 1].at);
  });
  return true;
}

/**
 * Вставити партію зі складу `key` (`SONG-215`) — у транзакції. Повертає номер
 * першого складу; вставляти нікуди — `null`. Складів у рядку більше, ніж у
 * скопійованому, — решта лишається, якою була, менше — зайві ноти не вставляються.
 */
export function pasteVocal(steps: VocalSteps, { parts, fromStart }: VocalClip, key: string): string | null {
  const song = songOf(steps.doc!);
  const here = linesFrom(song, syllableOf(key));
  if (!here) return null;
  const paired = parts.length === 1 || (fromStart && startsPart(song, syllableOf(key)));
  const [clip, target] = paired ? [parts, here] : [[parts.flat()], [here.flat()]];
  // Поділ міняє номери складів, тож пари — після нього.
  const same = clip.map((part, p) => !!target[p] && divideAs(song, part.flatMap((l) => l.letters), target[p]));
  clip.forEach((part, p) => !same[p] && part.forEach((line, i) => target[p]?.[i] && divideAs(song, line.letters, [target[p][i]])));

  const [starts, bars, times] = [lineStarts(song), barLines(song), sungTimes(song)];
  const pairs = clip.flatMap((part, p) => {
    const rows = (target[p] ?? []).map(({ ln, first }) => times[ln].slice(first));
    const flat = rows.flat();
    let done = 0;
    return part.map(({ steps: from }, i) => {
      const to = same[p] ? flat.slice(done, (done += from.length)) : (rows[i] ?? []);
      return from.slice(0, to.length).map((step, k) => ({ step, to: to[k] }));
    });
  });
  const songTickOf = ({ ln, from }: SungStep) => starts[ln] + from;
  const taps = pairs.flatMap((line) => {
    /** Наскільки склади рядка зрушили б, ставши в такт від риски `bar`. */
    const off = (bar: number) => line.reduce((sum, { step, to }) => sum + Math.abs(bar + step.at - songTickOf(to)), 0);
    const bar = bars.reduce((best, b) => (off(b) < off(best) ? b : best), bars[0]);
    return line.map(({ step, to }) => ({ key: to.key, at: bar + step.at, len: step.len }));
  });
  if (!taps.length) return null;
  pairs.flat().forEach(({ step, to }) => writeSyllable(steps, to.key, step.notes));
  placeTaps(song, taps);
  return taps[0].key;
}
