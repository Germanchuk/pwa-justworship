/**
 * Вокал (ADR-0027, JUS-63): доріжка, де крок — склад слова (`sung.ts`). Слів
 * вона не копіює, а час складів — спільний на всі голоси (`sungTime.ts`), тож
 * у записі доріжки лежать лише ноти цього голосу:
 *
 *   lanes[id].steps: Y.Map  номер складу → { midi? }        без ноти склад звучить тонікою
 *                           «номер#1»    → { midi?, at }    розспів: ще одна нота того
 *                                                           самого складу, через `at` тіків
 *
 * Номер стоїть позначкою на літерах складу, тож нота йде за ним, хоч би що
 * дописали поруч, розрізали Enter чи склеїли. Запис складу, якого вже немає
 * (об'єднали з сусіднім, стерли), лишається й чекає, поки він повернеться.
 */
import * as Y from "yjs";
import { memoOnDoc } from "./memo";
import { songOf, type Song } from "./song";
import { MIN_STEP, movedSyllable, pinSungTime, placeSungLine, settle, spread, stretchedSyllable, sungTimes, tappedLines, type SungStep, type Tap } from "./sungTime";

type Stored = { midi?: number; at?: number };
export type VocalSteps = Y.Map<Stored>;

/** Крок: склад або його розспів (`extra`, без тексту). */
export type VocalStep = SungStep & { extra: boolean; midi: number | null };

/** Номер складу кроку: у розспіву — того, до якого він належить. */
export const syllableOf = (key: string) => key.split("#")[0];

/** Записане в доріжці `id`; `null` — доріжки немає чи вона не вокал. */
export function vocalStepsOf(doc: Y.Doc, id: string): VocalSteps | null {
  const steps = doc.getMap<Y.Map<unknown>>("lanes").get(id)?.get("steps");
  return steps instanceof Y.Map ? (steps as VocalSteps) : null;
}

const allVocalSteps = (doc: Y.Doc): VocalSteps[] => [...doc.getMap("lanes").keys()].flatMap((id) => vocalStepsOf(doc, id) ?? []);

/** Кроки доріжки за номером рядка пісні: склади, поділені її розспівами; рядок без тактів чи без слів — порожньо. */
export const vocalLines = (steps: VocalSteps): VocalStep[][] => readLines(steps);

const readLines = memoOnDoc((steps: VocalSteps): VocalStep[][] => sungTimes(songOf(steps.doc!)).map(withExtras(steps)));

/** Склади рядка → кроки доріжки `steps`: склади, поділені її розспівами. */
function withExtras(steps: VocalSteps): (line: readonly SungStep[]) => VocalStep[] {
  // Розспіви — за номером свого складу, по порядку.
  const extras = new Map<string, { n: number; key: string; at: number | null }[]>();
  steps.forEach(({ at = null }, key) => {
    const [syllable, n] = key.split("#");
    if (n) extras.set(syllable, [...(extras.get(syllable) ?? []), { n: Number(n), key, at }].sort((a, b) => a.n - b.n));
  });
  return (line) =>
    line.flatMap((s) => {
      const more = extras.get(s.key) ?? [];
      const length = s.to - s.from;
      const starts = spread(settle([0, ...more.map((x) => x.at)], 0, length), length).map((at) => s.from + at);
      return [s.key, ...more.map((x) => x.key)].map((key, k) => ({
        ...s,
        key,
        from: starts[k],
        to: starts[k + 1] ?? s.to,
        text: k ? "" : s.text,
        extra: k > 0,
        midi: steps.get(key)?.midi ?? null,
      }));
    });
}

// ── Правки (у транзакції; `step` — крок з `vocalLines`) ────────────────────

function put(steps: VocalSteps, key: string, patch: Stored) {
  const next = Object.entries({ ...steps.get(key), ...patch }).filter(([, v]) => v !== undefined);
  if (next.length) steps.set(key, Object.fromEntries(next));
  else steps.delete(key);
}

/** Дати складу ноту; `null` — забрати. */
export function setVocalNote(steps: VocalSteps, { key, ln }: VocalStep, midi: number | null) {
  if (midi !== null) pinSungTime(songOf(steps.doc!), ln);
  put(steps, key, { midi: midi ?? undefined });
}

/** Ноти складу кроку `step` по порядку: він сам і його розспіви; `i` — котрий тут `step`. */
function notesOfSyllable(steps: VocalSteps, step: VocalStep) {
  const notes = vocalLines(steps)[step.ln].filter((s) => syllableOf(s.key) === syllableOf(step.key));
  return { notes, i: notes.findIndex((s) => s.key === step.key) };
}

/** Записати, де починаються розспіви складу (`notes[0]` — сам склад). */
const placeExtras = (steps: VocalSteps, notes: readonly { key: string; from: number }[]) =>
  notes.slice(1).forEach(({ key, from }) => put(steps, key, { at: from - notes[0].from }));

/** Що міняють у кроці: коли він починається, коли закінчується чи якою нотою співається. */
export type VocalChange = { from: number } | { to: number } | { midi: number };
/**
 * Правка кроку: `line` — яким стане його рядок, `write` — записати це. Мишею
 * крок спершу показують, а пишуть, коли відпустили, тож обидва — з одного розрахунку.
 */
export type VocalEdit = { line: VocalStep[]; write: () => void };

/** Кроки доріжки, якими їх зробить запис ритму (`SONG-203`, `placeTaps`): розспіви лишаються у своїх складах. */
export function tappedVocal(steps: VocalSteps, taps: readonly Tap[]): VocalStep[][] {
  const moved = tappedLines(songOf(steps.doc!), taps);
  const own = withExtras(steps);
  return vocalLines(steps).map((line, ln) => (moved.has(ln) ? own(moved.get(ln)!) : line));
}

/** Склади рядка стають, як у `line`, — в усіх голосах. */
const moveLine = (steps: VocalSteps, line: readonly SungStep[] | null): VocalEdit | null =>
  line && { line: withExtras(steps)(line), write: () => placeSungLine(songOf(steps.doc!), line[0].ln, line) };

/** Розспів `i` починається о `tick` — між сусідніми нотами: складів він не рухає, вони спільні. */
function moveExtra(steps: VocalSteps, notes: readonly VocalStep[], i: number, tick: number): VocalEdit | null {
  const [first, last] = [notes[i - 1].from + MIN_STEP, notes[i].to - MIN_STEP];
  const from = Math.max(first, Math.min(tick, last));
  if (first > last || from === notes[i].from) return null;
  const moved = (s: VocalStep) => (s.key === notes[i].key ? { ...s, from } : s.key === notes[i - 1].key ? { ...s, to: from } : s);
  return { line: vocalLines(steps)[notes[i].ln].map(moved), write: () => placeExtras(steps, notes.map(moved)) };
}

/**
 * Змінити крок; міняти нічого — `null`. Початок складу рухає і рядок після
 * нього, в усіх голосах (`SONG-183`), розспів лишається у своєму складі
 * (`SONG-184`). Кінець останньої ноти складу — кінець самого складу, решти —
 * початок наступного розспіву.
 */
export function vocalEdit(steps: VocalSteps, step: VocalStep, change: VocalChange): VocalEdit | null {
  const { key, ln, midi } = step;
  if ("midi" in change) {
    const line = vocalLines(steps)[ln].map((s) => (s.key === key ? { ...s, ...change } : s));
    return change.midi === midi ? null : { line, write: () => setVocalNote(steps, step, change.midi) };
  }
  const song = songOf(steps.doc!);
  const { notes, i } = notesOfSyllable(steps, step);
  if ("from" in change) return i ? moveExtra(steps, notes, i, change.from) : moveLine(steps, movedSyllable(song, ln, key, change.from));
  if (i + 1 < notes.length) return moveExtra(steps, notes, i + 1, change.to);
  return moveLine(steps, stretchedSyllable(song, ln, notes[0].key, change.to, notes[i].from + MIN_STEP - notes[0].from));
}

/** Розспів: друга половина кроку — окрема нота того самого складу, лише в цьому голосі. Повертає ключ нової; крок закороткий — `null`. */
export function splitVocalStep(steps: VocalSteps, step: VocalStep): string | null {
  const { notes, i } = notesOfSyllable(steps, step);
  const { key, from, to, midi } = notes[i];
  const half = Math.round((to - from) / 2 / MIN_STEP) * MIN_STEP;
  if (half < MIN_STEP || to - from - half < MIN_STEP) return null;
  const number = (s?: VocalStep) => Number(s?.key.split("#")[1] ?? 0);
  const added = `${syllableOf(key)}#${(number(notes[i]) + (i + 1 < notes.length ? number(notes[i + 1]) : number(notes[i]) + 2)) / 2}`;
  pinSungTime(songOf(steps.doc!), step.ln);
  if (midi !== null) put(steps, added, { midi });
  placeExtras(steps, [...notes.slice(0, i + 1), { key: added, from: from + half }, ...notes.slice(i + 1)]);
  return added;
}

/** Прибрати розспів: попередня нота складу тягнеться далі. */
export const removeVocalExtra = (steps: VocalSteps, key: string) => steps.delete(key);

/** Записи нового голосу: розспіви доріжки `from`, без нот. */
export function newVocalSteps(from: VocalSteps | null): VocalSteps {
  const steps = new Y.Map<Stored>();
  from?.forEach(({ at }, key) => at !== undefined && steps.set(key, { at }));
  return steps;
}

/** Зсунути ноти всіх вокальних доріжок на `semitones` — разом із тональністю пісні. */
export function shiftVocals(song: Song, semitones: number) {
  allVocalSteps(song.doc).forEach((steps) => steps.forEach(({ midi }, key) => midi !== undefined && put(steps, key, { midi: midi + semitones })));
}
