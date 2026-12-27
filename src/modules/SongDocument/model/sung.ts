/**
 * Склади в документі пісні (ADR-0027, ADR-0029, `SONG-181`). Слова діляться
 * самі, при читанні: за правилами (`syllables.ts`), а де посеред слова
 * починається акорд — рівно під ним (`SONG-194`). Документ про це не знає, тож
 * дописане слово поділене одразу.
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
 * час; далі правила його не ділять, лише акорд. Меж акорду вона не тримає:
 * пересунули його — пересунулась і межа. Що дописали в складі, входить у нього.
 * Далі свого слова позначка не діє: пробіл посеред складу лишає номер половині
 * з голосною, Enter — так само.
 *
 * Новий номер — id Yjs голосної складу: двоє, що позначили те саме слово
 * одночасно, дають той самий, а об'єднані й знову поділені склади дістають
 * свої ноти назад.
 */
import * as Y from "yjs";
import { songBars, type LineBars } from "./bars";
import { memoOnDoc } from "./memo";
import { readMeta } from "./meta";
import { layoutOf, lineKind } from "./read";
import { chordSpans } from "./sheetLayout";
import { songOf, type Song } from "./song";
import { bordersOf, isVowel, wordsOf, type Cell, type Word } from "./syllables";

/**
 * Склад: номер, символи `[from, to)` рядка слів і місця його першої та
 * останньої літери. У кроку (`SungLine.steps`) `from` і `to` охоплюють і
 * приєднане слово без голосної, а літери — лише свої.
 */
export type Syllable = { key: string; from: number; to: number; first: number; last: number };
/** Акорд, що починається посеред слова: перед літерою `at` — межа складів, і ставить її він. */
export type ChordTurn = { at: number; name: string };
/** Слово, що співається, — складами. */
export type SungWord = Word & { syllables: Syllable[]; turns: ChordTurn[] };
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

/** Скільки голосних слова перед місцем `at`: між двома сусідніми голосними — один проміжок, у ньому й межа. */
const vowelsBefore = ({ cells }: Word, at: number) => cells.filter((c) => c.at < at && isVowel(c)).length;

/** Акорд, що сам ділить слово в проміжку, де місце `at`: руками межі там не поставити й не прибрати. */
export const turnAt = (word: SungWord, at: number): ChordTurn | undefined =>
  word.turns.find((t) => t.at === at) ?? word.turns.find((t) => vowelsBefore(word, t.at) === vowelsBefore(word, at));

/**
 * Переходи на новий акорд посеред слова (`SONG-194`): межа — рівно між літерою
 * перед акордом і літерою під його першим символом (Вова 2026-12-26).
 */
function turnsOf({ cells }: Word, chords: string, bars: LineBars): ChordTurn[] {
  if (!chordSpans(chords, bars)) return [];
  const turns = new Map<number, ChordTurn>();
  bars.blocks.forEach(({ from, charFrom, name }) => {
    const i = cells.findIndex((c) => c.letter >= charFrom);
    // З першого акорду рядок починається, а не переходить на нього: усе перед ним — теж під ним.
    if (from && i > 0) turns.set(cells[i].at, { at: cells[i].at, name });
  });
  return [...turns.values()];
}

/** Межі слова `borders`, де в проміжках між голосними з акордом `turns` ділить лише він. */
const turned = (word: Word, borders: readonly number[], turns: readonly ChordTurn[]) =>
  [...borders.filter((b) => !turns.some((t) => vowelsBefore(word, t.at) === vowelsBefore(word, b))), ...turns.map((t) => t.at)].sort((a, b) => a - b);

/** Де починаються нові склади слова рядка `ln`; `borders` — за позначками, а без них — за правилами. */
type Divide = (word: Word, borders: readonly number[], turns: readonly ChordTurn[], ln: number) => readonly number[];

function read(text: Y.Text, marks: readonly Mark[], divide: Divide): SungLine[] {
  type Draft = { syllable: Syllable; step: Syllable; own: string | null; id: string; vowel: boolean };
  const drafts: Draft[] = [];
  const bars = songBars(songOf(text.doc!), readMeta(text.doc!).timeSignature);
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
      const turns = turnsOf(word, l.chords, bars[ln]);
      const starts = [cells[0].at, ...divide(word, marked.length ? written : bordersOf(word), turns, ln)];
      const syllables = starts.map((from, i): Syllable => {
        const to = starts[i + 1] ?? word.to;
        const inside = cells.filter((c) => c.at >= from && c.at < to);
        // Акорд посеред складу ділить його й далі (`markLine`): номер — від частини з голосною, а не від сусідньої.
        const cuts = [from, ...turns.map((t) => t.at).filter((t) => t > from && t < to), to];
        const core = cuts.slice(1).map((end, k) => inside.filter((c) => c.at >= cuts[k] && c.at < end)).find((part) => part.some(isVowel)) ?? inside;
        const main = core.find(isVowel);
        const syllable = { key: "", from, to, first: inside[0].letter, last: inside[inside.length - 1].letter };
        const step = { ...syllable, from: i ? from : (waiting ?? from) };
        const own = markOf(main ?? core[0]).syl ?? core.map((c) => markOf(c).syl).find(Boolean) ?? null;
        steps.push(step);
        drafts.push({ syllable, step, own, id: markOf(main ?? core[0]).id, vowel: !!main });
        return syllable;
      });
      list.push({ ...word, syllables, turns });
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
const sungLinesOf = memoOnDoc((text: Y.Text) => read(text, marksOf(text), turned));

/** Слово рядка `ln`, у якому склад `key`. */
export const wordOfSyllable = (song: Song, ln: number, key: string): SungWord | undefined =>
  sungLines(song)[ln]?.list.find((w) => w.syllables.some((s) => s.key === key));

// ── Правки (у транзакції) ──────────────────────────────────────────────────

/** Записати позначки слів рядка `ln`, поділених за `divide`; уже позначеного не чіпає. */
function mark(song: Song, ln: number, divide: Divide, which: (word: Word) => boolean = () => true) {
  const marks = marksOf(song.text);
  const { at, list } = read(song.text, marks, (word, borders, turns, line) => (line === ln && which(word) ? divide(word, borders, turns, ln) : borders))[ln];
  list.filter(which).forEach(({ syllables }) =>
    syllables.forEach(({ key, from, to }) => {
      if (marks.slice(at + from, at + to).some((m) => m.syl !== key)) song.text.format(at + from, to - from, { syl: key });
    }),
  );
}

/**
 * Закріпити номери складів рядка: перед першим записом про них. Межа, яку
 * ставить акорд, лишається за ним; `leaves` — він від неї зараз піде, а склади
 * мають лишитись.
 */
export const markLine = (song: Song, ln: number, leaves: (turn: ChordTurn) => boolean = () => false) =>
  mark(song, ln, (word, borders, turns) => turned(word, borders, turns.filter(leaves)));

/**
 * Межа складів перед літерою на місці `at` рядка `ln`: є — прибрати, немає —
 * поставити; де ділить акорд (`turnAt`), нічого не міняється. Повертає номер
 * складу, у якому ця літера тепер.
 */
export function toggleBorder(song: Song, ln: number, at: number): string {
  const here = (w: Word) => at >= w.from && at < w.to;
  const own = () => sungLines(song)[ln].list.find(here)!;
  if (!turnAt(own(), at)) mark(song, ln, (_, was) => (was.includes(at) ? was.filter((b) => b !== at) : [...was, at].sort((a, b) => a - b)), here);
  return own().syllables.find((s) => at >= s.from && at < s.to)!.key;
}
