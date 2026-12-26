/**
 * Кроки рядка слів для редактора вокалу (`SONG-181`). Сам застосунок слів на
 * склади не ділить (Вова 2026-12-26): слово — один крок, поки людина не
 * поставила в ньому знак складу (`cuts.ts`) чи `___` (`SONG-177`).
 *
 * Слово без голосної («в», «з») окремо не заспівати — воно йде з наступним
 * словом, а в кінці рядка — з попереднім. Записи з цифрами («2р.», «x2») не
 * співаються.
 */

/** Крок: символи `[from, to)` рядка слів і `letter` — його перша голосна (немає — перша літера): за нею крок упізнається (`vocal.ts`). */
export type Syllable = { from: number; to: number; letter: number };

const VOWEL = /[аеєиіїоуюяёыэaeiouy]/i;
/** Слово: літери (й буває двома символами — `\p{M}`), апостроф у будь-якому записі, знаки складів і `___`. */
const WORD = /[\p{L}\p{M}'’ʼ`‘_·•]+/gu;

export function syllablesOf(words: string): Syllable[] {
  const out: Syllable[] = [];
  /** Початок слів без голосної, що чекають на наступне. */
  let waiting: number | null = null;
  for (const { 0: word, index } of words.matchAll(WORD)) {
    if (/\d/.test((words[index - 1] ?? "") + (words[index + word.length] ?? ""))) continue;
    const parts = Array.from(word.matchAll(/[^_·•]+[_·•]*/g)).filter((p) => /\p{L}/u.test(p[0]));
    if (parts.length === 1 && !VOWEL.test(word) && !/[·•]/.test(word)) {
      waiting ??= index + parts[0].index;
      continue;
    }
    for (const { 0: part, index: at } of parts) {
      const from = index + at;
      const vowel = part.search(VOWEL);
      out.push({ from: waiting ?? from, to: from + part.length, letter: from + (vowel < 0 ? part.search(/\p{L}/u) : vowel) });
      waiting = null;
    }
  }
  if (waiting !== null && out.length) out[out.length - 1].to = words.trimEnd().length;
  return out;
}

/** Крок на екрані: без знаків складу, `___` і розділових знаків з країв. */
export const syllableText = (words: string, { from, to }: Syllable) =>
  words
    .slice(from, to)
    .replace(/[_·•]+/g, "")
    .replace(/^[^\p{L}'’ʼ`‘]+|[^\p{L}\p{M}'’ʼ`‘]+$/gu, "");
