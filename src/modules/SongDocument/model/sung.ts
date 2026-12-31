/**
 * Склади в документі пісні (ADR-0027, ADR-0029, `SONG-181`). Слова діляться
 * самі, при читанні, за правилами (`syllables.ts`); акорди над словом на поділ
 * не впливають (`SONG-194`). Документ про це не знає, тож дописане слово
 * поділене одразу.
 *
 * Поділ, який поправила людина, тримає позначка на літерах — форматування
 * `Y.Text`. Самого тексту вона не змінює, тож ні аркуш, ні акорди, ні
 * копіювання про склади не знають; скасоване стирання повертає літери разом з
 * нею, в усіх учасників.
 *
 *   Не{syl: a}бе{syl: b}са{syl: c}     syl — номер складу: під ним доріжка
 *                                            вокалу тримає ноту (`vocal.ts`)
 *
 * Позначка з'являється, коли слово поділили по-своєму чи дали йому ноту або
 * час; далі правила його не ділять. Що дописали в складі, входить у нього.
 * Далі свого слова позначка не діє: пробіл посеред складу лишає номер половині
 * з голосною, Enter — так само.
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

/**
 * Склад: номер, символи `[from, to)` рядка слів і місця його першої та
 * останньої літери. У кроку (`SungLine.steps`) `from` і `to` охоплюють і
 * приєднане слово без голосної, а літери — лише свої.
 */
export type Syllable = { key: string; from: number; to: number; first: number; last: number };
/** Слово, що співається, — складами. */
export type SungWord = Word & { syllables: Syllable[] };
/** Рядок пісні: `at` — де в тексті пісні його слова; `steps` — склади з приєднаними словами без голосної. */
export type SungLine = { at: number; words: string; list: SungWord[]; steps: Syllable[] };

/** Символ тексту пісні: id Yjs і номер складу. */
type Mark = { id: string; syl: string | null };

function marksOf(text: Y.Text): Mark[] {
  const out: Mark[] = [];
  let syl: string | null = null;
  for (let item = text._start; item; item = item.right) {
    if (item.deleted) continue;
    const { content } = item;
    if (content instanceof Y.ContentFormat) {
      if (content.key === "syl") syl = content.value as unknown as string | null;
    } else if (item.countable) for (let i = 0; i < item.length; i++) out.push({ id: `${item.id.client}:${item.id.clock + i}`, syl });
  }
  return out;
}

/** Id Yjs кожного символу тексту пісні: за ними акорд упізнають, хоч би де він тепер стояв (`sungTime.ts`). */
export const charIds = memoOnDoc((text: Y.Text): string[] => marksOf(text).map((m) => m.id));

/** Де починаються нові склади слова рядка `ln`; `borders` — за позначками, а без них — за правилами. */
type Divide = (word: Word, borders: readonly number[], ln: number) => readonly number[];

function read(text: Y.Text, marks: readonly Mark[], divide: Divide): SungLine[] {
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
      const starts = [cells[0].at, ...divide(word, marked.length ? written : bordersOf(word), ln)];
      const syllables = starts.map((from, i): Syllable => {
        const to = starts[i + 1] ?? word.to;
        const inside = cells.filter((c) => c.at >= from && c.at < to);
        const main = inside.find(isVowel);
        const syllable = { key: "", from, to, first: inside[0].letter, last: inside[inside.length - 1].letter };
        const step = { ...syllable, from: i ? from : (waiting ?? from) };
        const own = markOf(main ?? inside[0]).syl ?? inside.map((c) => markOf(c).syl).find(Boolean) ?? null;
        steps.push(step);
        drafts.push({ syllable, step, own, id: markOf(main ?? inside[0]).id, vowel: !!main });
        return syllable;
      });
      list.push({ ...word, syllables });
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
const sungLinesOf = memoOnDoc((text: Y.Text) => read(text, marksOf(text), (_, borders) => borders));

/** Слово рядка `ln`, у якому склад `key`. */
export const wordOfSyllable = (song: Song, ln: number, key: string): SungWord | undefined =>
  sungLines(song)[ln]?.list.find((w) => w.syllables.some((s) => s.key === key));

// ── Правки (у транзакції) ──────────────────────────────────────────────────

/** Записати позначки слів рядка `ln`, поділених за `divide`; уже позначеного не чіпає. */
function mark(song: Song, ln: number, divide: Divide, which: (word: Word) => boolean = () => true) {
  const marks = marksOf(song.text);
  const { at, list } = read(song.text, marks, (word, borders, line) => (line === ln && which(word) ? divide(word, borders, ln) : borders))[ln];
  list.filter(which).forEach(({ syllables }) =>
    syllables.forEach(({ key, from, to }) => {
      if (marks.slice(at + from, at + to).some((m) => m.syl !== key)) song.text.format(at + from, to - from, { syl: key });
    }),
  );
}

/** Закріпити номери складів рядка: перед першим записом про них. */
export const markLine = (song: Song, ln: number) => mark(song, ln, (_, borders) => borders);

/**
 * Межа складів перед літерою на місці `at` рядка `ln`: є — прибрати, немає —
 * поставити. Повертає номер складу, у якому ця літера тепер.
 */
export function toggleBorder(song: Song, ln: number, at: number): string {
  const here = (w: Word) => at >= w.from && at < w.to;
  mark(song, ln, (_, was) => (was.includes(at) ? was.filter((b) => b !== at) : [...was, at].sort((a, b) => a - b)), here);
  return sungLines(song)[ln].list.find(here)!.syllables.find((s) => at >= s.from && at < s.to)!.key;
}

/** Поділити слова рядка `ln` на місцях `borders` — і лише на них, від місця `from` до `to` включно (`SONG-215`). */
export const divideLine = (song: Song, ln: number, borders: readonly number[], from: number, to: number) =>
  mark(song, ln, (word, was) =>
    [...was.filter((b) => b < from || b > to), ...borders.filter((b) => b > word.from && b < word.to)].sort((a, b) => a - b),
  );
