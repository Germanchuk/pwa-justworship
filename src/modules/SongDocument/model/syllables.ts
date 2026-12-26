/**
 * Слова рядка й правила поділу на склади — без документа (`sung.ts` тримає
 * поділ у ньому). За ними слова діляться самі (`SONG-190`, Вова 2026-12-26);
 * далі поділ править людина, а акорд посеред слова — завжди (`SONG-194`).
 */

/** Літера слова, яку не розірвати: з надрядковими знаками («й» двома символами) й апострофом перед нею. `at` — де починається в рядку, `letter` — де в ньому сама літера. */
export type Cell = { at: number; letter: number; text: string };
/** Слово рядка: символи `[from, to)` і його літери. */
export type Word = { from: number; to: number; cells: Cell[] };

export const APOSTROPHE = "'’ʼ`‘";
/** `_` розтягує склад під акорд (`SONG-177`) — він усередині слова, але не літера. */
const WORD = new RegExp(`[\\p{L}\\p{M}${APOSTROPHE}_]+`, "gu");
/** Апостроф — з літерою після нього, а в кінці слова — з літерою перед ним. */
const CELL = new RegExp(`[${APOSTROPHE}]*\\p{L}\\p{M}*(?:[${APOSTROPHE}]+(?![\\p{L}${APOSTROPHE}]))?`, "gu");
/** Літера, а не апостроф: `ʼ` (U+02BC) для Unicode — теж літера. */
const LETTER = new RegExp(`[^\\P{L}${APOSTROPHE}]`, "u");
/** Голосна; «й» двома символами (`и` і дужка) — приголосна. */
const VOWEL = /[аеєиіїоуюяёыэaeiouy](?!\u0306)/i;
/** Кирилиця: для латинки українські правила межі брешуть («lo-ve»), її ділять руками. */
const CYRILLIC_VOWEL = /[аеєиіїоуюяёыэ](?!\u0306)/i;

export const isVowel = ({ text }: Cell) => VOWEL.test(text);

/** Слова рядка; записи з цифрою поряд («2р.», «x2») не співаються. */
export const wordsOf = (words: string): Word[] =>
  Array.from(words.matchAll(WORD), ({ 0: text, index }) => ({
    from: index,
    to: index + text.length,
    cells: Array.from(text.matchAll(CELL), (m) => ({ at: index + m.index, letter: index + m.index + m[0].search(LETTER), text: m[0] })),
  })).filter(({ from, to }) => LETTER.test(words.slice(from, to)) && !/\d/.test((words[from - 1] ?? "") + (words[to] ?? "")));

/**
 * Де ділити слово за правилами — місця в рядку, з яких починаються нові склади.
 * Складів стільки, скільки голосних. Одна приголосна між ними йде далі
 * («го-ра»), з кількох перша лишається («Од-не»), перед апострофом — завжди
 * межа («Ім-ʼя»). `ь` — зі своєю літерою, `дз` і `дж` — одна приголосна.
 */
export function bordersOf({ cells }: Word): number[] {
  const vowels = cells.flatMap((c, i) => (CYRILLIC_VOWEL.test(c.text) ? [i] : []));
  return vowels.slice(1).map((next, k) => {
    const between = cells.slice(vowels[k] + 1, next + 1);
    const apostrophe = between.find((c) => APOSTROPHE.includes(c.text[0]));
    if (apostrophe) return apostrophe.at;
    const consonants = between
      .slice(0, -1)
      .filter((c, i, all) => !/^ь/i.test(c.text) && !(i > 0 && /^д$/i.test(all[i - 1].text) && /^[зж]$/i.test(c.text)));
    return (consonants[1] ?? consonants[0] ?? cells[next]).at;
  });
}

/** Склад на екрані: без `_` і розділових знаків з країв. */
export const syllableText = (words: string, from: number, to: number) =>
  words
    .slice(from, to)
    .replace(/_+/g, "")
    .replace(new RegExp(`^[^\\p{L}${APOSTROPHE}]+|[^\\p{L}\\p{M}${APOSTROPHE}]+$`, "gu"), "");
