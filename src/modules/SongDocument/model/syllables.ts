/**
 * Кроки рядка слів для редактора вокалу (`SONG-181`): слово — один крок, поки в
 * ньому немає `_` (`pads.ts`). Ставить його людина — руками або кнопкою
 * «Поділити на склади» одразу в усій пісні (`bordersOf`); сам застосунок слів не
 * ділить (Вова 2026-12-26).
 *
 * Слово без голосної («в», «з») окремо не заспівати — воно йде з наступним
 * словом, а в кінці рядка — з попереднім. Записи з цифрами («2р.», «x2») не
 * співаються.
 */

/** Крок: символи `[from, to)` рядка слів і `letter` — його перша голосна (немає — перша літера): за нею крок упізнається (`vocal.ts`). */
export type Syllable = { from: number; to: number; letter: number };

/** Голосна; «й» двома символами (`и` і дужка) — приголосна. */
const VOWEL = /[аеєиіїоуюяёыэaeiouy](?!\u0306)/i;
/** Слово: літери (буває й двома символами — `\p{M}`), апостроф у будь-якому записі й `_`. */
const WORD = /[\p{L}\p{M}'’ʼ`‘_]+/gu;
/** Запис із цифрою поряд («2р.», «x2») — не слово. */
const nearDigit = (words: string, at: number, word: string) => /\d/.test((words[at - 1] ?? "") + (words[at + word.length] ?? ""));

export function syllablesOf(words: string): Syllable[] {
  const out: Syllable[] = [];
  /** Початок слів без голосної, що чекають на наступне. */
  let waiting: number | null = null;
  for (const { 0: word, index } of words.matchAll(WORD)) {
    if (nearDigit(words, index, word)) continue;
    const parts = Array.from(word.matchAll(/[^_]+_*/g)).filter((p) => /\p{L}/u.test(p[0]));
    if (parts.length === 1 && !VOWEL.test(word) && !word.includes("_")) {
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

/** Крок на екрані: без `_` і розділових знаків з країв. */
export const syllableText = (words: string, { from, to }: Syllable) =>
  words
    .slice(from, to)
    .replace(/_+/g, "")
    .replace(/^[^\p{L}'’ʼ`‘]+|[^\p{L}\p{M}'’ʼ`‘]+$/gu, "");

// ── «Поділити на склади» ───────────────────────────────────────────────────

/** Кирилиця: для латинки українські правила межі брешуть («lo-ve»), її ділять руками. */
const VOWELS = /[аеєиіїоуюяёыэ](?!\u0306)/gi;

/** Де поставити `_`, щоб поділити рядок слів на склади; слова, де `_` уже є, лишаються як є. */
export function bordersOf(words: string): number[] {
  const out: number[] = [];
  for (const { 0: word, index } of words.matchAll(WORD)) {
    if (word.includes("_") || nearDigit(words, index, word)) continue;
    const vowels = Array.from(word.matchAll(VOWELS), (m) => m.index);
    vowels.slice(1).forEach((next, i) => out.push(index + border(word, vowels[i], next)));
  }
  return out;
}

/**
 * Межа між сусідніми голосними `v` і `next` слова: одна приголосна йде далі
 * («го_ра»), з кількох перша лишається («Од_не»), перед апострофом — завжди
 * («Ім_ʼя»). `ь` і надрядкові знаки — зі своєю літерою, `дз` і `дж` — одна
 * приголосна.
 */
function border(word: string, v: number, next: number): number {
  const consonants: number[] = [];
  for (let i = v + 1; i < next; i++) {
    if (/['’ʼ`‘]/.test(word[i])) return i;
    if (/[ь\p{M}]/iu.test(word[i]) || (i > v + 1 && /^д[зж]$/i.test(word.slice(i - 1, i + 1)))) continue;
    consonants.push(i);
  }
  return consonants[1] ?? consonants[0] ?? next;
}
