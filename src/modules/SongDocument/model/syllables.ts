/**
 * Склади рядка слів — кроки редактора вокалу (`SONG-181`). Склад — рівно одна
 * голосна. Приголосні між двома голосними діляться так:
 *
 *  - одна йде до наступного складу: «го-ра»;
 *  - кілька — перша лишається, решта йде далі: «Од-не», «сер-ця», «прос-лав»;
 *    `ь` тримається своєї літери («силь-ний»), `дз` і `дж` — одна приголосна;
 *  - перед апострофом — завжди межа: «Ім-ʼя»;
 *  - `___` між голосними (`SONG-177`) — межа, яку поставив автор, головніша за правила.
 *
 * Слово без голосної («в», «з») співається з наступним складом, а в кінці рядка
 * — з попереднім. Записи з цифрами («2р.», «x2») не співаються.
 */

/** Склад: символи `[from, to)` рядка слів і `vowel` — його голосна (за нею склад упізнається, `vocal.ts`). */
export type Syllable = { from: number; to: number; vowel: number };

const VOWEL = /[аеєиіїоуюяёыэaeiouy]/i;
const APOSTROPHE = /['’ʼ`]/;

/** Приголосні слова на `[a, b)`, кожна разом із `ь` і другою літерою `дз`/`дж`: де починається й чи це апостроф. */
function consonants(text: string, a: number, b: number) {
  const out: { at: number; apostrophe: boolean }[] = [];
  for (let i = a; i < b; i++) {
    if (/ь/i.test(text[i]) && out.length) continue;
    if (/[зж]/i.test(text[i]) && /д/i.test(text[i - 1] ?? "") && i > a) continue;
    out.push({ at: i, apostrophe: APOSTROPHE.test(text[i]) });
  }
  return out;
}

/** Де починається наступний склад між голосними `v` і `next` одного слова. */
function border(text: string, v: number, next: number): number {
  const pad = text.slice(v + 1, next).match(/_+/);
  if (pad) return v + 1 + pad.index! + pad[0].length;
  const between = consonants(text, v + 1, next);
  const apostrophe = between.find((c) => c.apostrophe);
  if (apostrophe) return apostrophe.at;
  return (between.length > 1 ? between[1] : between[0])?.at ?? next;
}

export function syllablesOf(words: string): Syllable[] {
  const out: Syllable[] = [];
  /** Початок слів без голосної, що чекають на наступний склад. */
  let waiting: number | null = null;
  for (const m of words.matchAll(/[\p{L}'’ʼ`_]+/gu)) {
    const [a, b] = [m.index, m.index + m[0].length];
    if (!/\p{L}/u.test(m[0]) || /\d/.test((words[a - 1] ?? "") + (words[b] ?? ""))) continue;
    const vowels: number[] = [];
    for (let i = a; i < b; i++) if (VOWEL.test(words[i])) vowels.push(i);
    if (!vowels.length) {
      waiting ??= a;
      continue;
    }
    vowels.forEach((vowel, i) => {
      const from = i ? out[out.length - 1].to : (waiting ?? a);
      out.push({ from, to: i + 1 < vowels.length ? border(words, vowel, vowels[i + 1]) : b, vowel });
    });
    waiting = null;
  }
  if (waiting !== null && out.length) out[out.length - 1].to = words.trimEnd().length;
  return out;
}

/** Склад на екрані: без символів вирівнювання й розділових знаків з країв. */
export const syllableText = (words: string, { from, to }: Syllable) =>
  words
    .slice(from, to)
    .replace(/_+/g, "")
    .replace(/^[^\p{L}'’ʼ]+|[^\p{L}'’ʼ]+$/gu, "");
