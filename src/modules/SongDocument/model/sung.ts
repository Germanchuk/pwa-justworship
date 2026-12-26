/**
 * Склади в документі пісні (ADR-0027, `SONG-181`): позначка на літерах слова —
 * форматування `Y.Text`. Самого тексту вона не змінює, тож ні аркуш, ні
 * акорди, ні копіювання про склади не знають; скасоване стирання повертає
 * літери разом з нею, в усіх учасників.
 *
 *   Не{syl: a}бе{syl: b}са{syl: c}     syl   — номер складу: під ним доріжка
 *                                              вокалу тримає ноту (`vocal.ts`)
 *                                      whole — слово лишили цілим: «Поділити
 *                                              на склади» його обмине
 *
 * Позначка з'являється, коли слово поділили чи дали йому ноту або час;
 * непозначене слово — один склад. Що дописали в складі, входить у нього.
 * Далі свого слова позначка не діє: пробіл посеред складу лишає номер
 * половині з голосною, Enter — так само.
 *
 * Новий номер — id Yjs голосної складу: двоє, що позначили те саме слово
 * одночасно, дають той самий, а об'єднані й знову поділені склади дістають
 * свої ноти назад.
 */
import * as Y from "yjs";
import { memoOnDoc } from "./memo";
import { layoutOf, lineKind } from "./read";
import type { Song } from "./song";
import { bordersOf, isVowel, wordsOf, type Cell, type Word } from "./syllables";

/** Склад: номер і символи `[from, to)` рядка слів. */
export type Syllable = { key: string; from: number; to: number };
/** Слово, що співається, — складами; `whole` — людина лишила його цілим. */
export type SungWord = Word & { syllables: Syllable[]; whole: boolean };
/** Рядок пісні: `at` — де в тексті пісні його слова; `steps` — склади з приєднаними словами без голосної. */
export type SungLine = { at: number; words: string; list: SungWord[]; steps: Syllable[] };

/** Символ тексту пісні: id Yjs і позначка. */
type Mark = { id: string; syl: string | null; whole: boolean };

function marksOf(text: Y.Text): Mark[] {
  const out: Mark[] = [];
  let [syl, whole]: [string | null, boolean] = [null, false];
  for (let item = text._start; item; item = item.right) {
    if (item.deleted) continue;
    const { content } = item;
    if (content instanceof Y.ContentFormat) {
      if (content.key === "syl") syl = content.value as unknown as string | null;
      if (content.key === "whole") whole = !!content.value;
    } else if (item.countable) for (let i = 0; i < item.length; i++) out.push({ id: `${item.id.client}:${item.id.clock + i}`, syl, whole });
  }
  return out;
}

/** Поділ слова: місця в рядку, з яких починаються нові склади. */
type Division = { borders: readonly number[]; whole: boolean };
/** Який поділ слова рядка `ln` читати замість записаного. */
type Divide = (word: Word, was: Division, ln: number) => Division;

function read(text: Y.Text, marks: readonly Mark[], divide: Divide = (_, was) => was): SungLine[] {
  type Draft = { syllable: Syllable; step: Syllable; own: string | null; id: string; vowel: boolean };
  const drafts: Draft[] = [];
  const lines = layoutOf(text).map((l, ln): SungLine => {
    const [at, words] = [l.at + 1, lineKind(l) === "segment" ? l.words : ""];
    const markOf = (c: Cell) => marks[at + c.letter];
    const [list, steps]: [SungWord[], Syllable[]] = [[], []];
    /** Початок слів без голосної («в», «з»): окремо не заспівати, тож вони йдуть з наступним словом, у кінці рядка — з попереднім. */
    let waiting: number | null = null;
    for (const word of wordsOf(words)) {
      const { cells } = word;
      if (!cells.some(isVowel)) {
        waiting ??= cells[0].at;
        continue;
      }
      // Літера без позначки входить у склад ліворуч, на початку слова — праворуч.
      const marked = cells.filter((c) => markOf(c).syl);
      const written = marked.filter((c, i) => i > 0 && markOf(c).syl !== markOf(marked[i - 1]).syl).map((c) => c.at);
      const { borders, whole } = divide(word, { borders: written, whole: marked.some((c) => markOf(c).whole) }, ln);
      const starts = [cells[0].at, ...borders];
      const syllables = starts.map((from, i): Syllable => ({ key: "", from, to: starts[i + 1] ?? word.to }));
      syllables.forEach((syllable, i) => {
        const inside = cells.filter((c) => c.at >= syllable.from && c.at < syllable.to);
        const vowel = inside.find(isVowel);
        const own = markOf(vowel ?? inside[0]).syl ?? inside.map((c) => markOf(c).syl).find(Boolean) ?? null;
        const step = { ...syllable, from: i ? syllable.from : (waiting ?? syllable.from) };
        steps.push(step);
        drafts.push({ syllable, step, own, id: markOf(vowel ?? inside[0]).id, vowel: !!vowel });
      });
      list.push({ ...word, syllables, whole });
      waiting = null;
    }
    if (waiting !== null && steps.length) steps[steps.length - 1].to = words.trimEnd().length;
    return { at, words, list, steps };
  });

  // Номер — один на пісню. Він лишається складу з голосною: «б» від поділеного «бе» ноти не забирає.
  const taken = new Set(marks.map((m) => m.syl));
  const used = new Set<string>();
  for (const { syllable, step, own, id } of [...drafts.filter((d) => d.vowel), ...drafts.filter((d) => !d.vowel)]) {
    let key = own;
    if (!key || used.has(key)) for (key = id; used.has(key) || taken.has(key); ) key += "+";
    used.add(key);
    syllable.key = step.key = key;
  }
  return lines;
}

/** Рядки пісні складами, за номером рядка; структурні примітки не співаються. */
export const sungLines = (song: Song): SungLine[] => sungLinesOf(song.text);
const sungLinesOf = memoOnDoc((text: Y.Text) => read(text, marksOf(text)));

/** Слово рядка `ln`, у якому склад `key`. */
export const wordOfSyllable = (song: Song, ln: number, key: string): SungWord | undefined =>
  sungLines(song)[ln]?.list.find((w) => w.syllables.some((s) => s.key === key));

// ── Правки (у транзакції) ──────────────────────────────────────────────────

/** Записати позначки слів, які вибрав `which`; уже позначеного не чіпає. */
function mark(song: Song, which: (word: SungWord, ln: number) => boolean, divide?: Divide): SungLine[] {
  const marks = marksOf(song.text);
  const lines = read(song.text, marks, divide);
  lines.forEach(({ at, list }, ln) =>
    list.forEach((word) => {
      if (!which(word, ln)) return;
      word.syllables.forEach(({ key, from, to }) => {
        if (marks.slice(at + from, at + to).every((m) => m.syl === key && m.whole === word.whole)) return;
        song.text.format(at + from, to - from, { syl: key, whole: word.whole || null });
      });
    }),
  );
  return lines;
}

/** Закріпити номери складів рядка: перед першим записом про них. */
export const markLine = (song: Song, ln: number) => void mark(song, (_, at) => at === ln);

/**
 * Межа складів перед літерою на місці `at` рядка `ln`: є — прибрати, немає —
 * поставити. Повертає номер складу, у якому ця літера тепер.
 */
export function toggleBorder(song: Song, ln: number, at: number): string {
  const here = (w: Word, line: number) => line === ln && at >= w.from && at < w.to;
  const lines = mark(song, here, (word, was, line) => {
    if (!here(word, line)) return was;
    const borders = was.borders.includes(at) ? was.borders.filter((b) => b !== at) : [...was.borders, at].sort((a, b) => a - b);
    return { borders, whole: !borders.length };
  });
  return lines[ln].list.flatMap((w) => w.syllables).find((s) => at >= s.from && at < s.to)!.key;
}

/** Чи є в пісні слова, які «Поділити на склади» поділить. */
export const canDivide = (song: Song): boolean => sungLines(song).some((l) => l.list.some(dividable));
const dividable = (w: SungWord) => w.syllables.length === 1 && !w.whole && bordersOf(w).length > 0;

/** Поділити на склади всі слова пісні, крім поділених і тих, що лишили цілими. */
export const divideWords = (song: Song) =>
  void mark(
    song,
    (w) => w.syllables.length > 1,
    (word, was) => (was.borders.length || was.whole ? was : { borders: bordersOf(word), whole: false }),
  );
