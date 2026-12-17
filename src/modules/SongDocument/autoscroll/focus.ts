/**
 * Фокусний рядок (`SCROLL-1`–`SCROLL-3`): рядок під міткою — з нього стартує
 * автоскрол. Мітка стоїть на своєму місці екрана (вертикально — центр, у
 * смузі — чверть ширини, на нотному стані — під зоною «де ми»), а пісня
 * гортається під нею. Перший рядок до цього місця не догорнути, тож на краях
 * пісні мітка з'їжджає (`SCROLL-2`): на самому початку вона на першому рядку й
 * доїжджає до свого місця, поки гортаєш; наприкінці так само — до останнього.
 * Так фокусним можна зробити кожен рядок (Герман 2026-12-18).
 *
 * Те саме правило веде екран, поки автоскрол іде: мить стоїть там, де стояла б
 * мітка. Тож старт не смикає екран, а ініціатор, гортаючи, ставить позицію на
 * будь-який рядок (`SCROLL-26`), і на перший теж.
 *
 * Без DOM: px уздовж осі прокрутки.
 */

export type Track = {
  /** Найбільша прокрутка. */
  max: number;
  /** Місце мітки — px від початку видимої області. */
  spot: number;
  /** Перший і останній рядок, що звучать, — px від початку вмісту. */
  first: number;
  last: number;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * Краї: скільки гортати, поки мітка з першого рядка дійде до свого місця
 * (`a`), і скільки — поки від свого місця до останнього (`b`). Мітка йде
 * екраном так само швидко, як пісня, назустріч їй — тож рядки пропливають під
 * нею вдвічі швидше, ніж посередині.
 */
function edges({ max, spot, first, last }: Track) {
  const a = Math.max(0, spot - first);
  const b = Math.max(0, last - max - spot);
  return { a, b, short: a + b > max };
}

/**
 * Де мітка при прокрутці `s` — px від початку вмісту. Пісня, якій на обидва
 * краї бракує прокрутки, — від першого рядка до останнього рівно за всю
 * прокрутку; без прокрутки — лише перший.
 */
export function focusAt(t: Track, s: number): number {
  const { max, spot, first, last } = t;
  if (max <= 0 || last <= first) return first;
  const { a, b, short } = edges(t);
  s = clamp(s, 0, max);
  if (short) return first + ((last - first) * s) / max;
  if (s < a) return first + (spot + a - first) * (s / a);
  if (s > max - b) return last - (last - (max - b + spot)) * ((max - s) / b);
  return clamp(s + spot, first, last);
}

/**
 * Прокрутка, за якої мітка стоїть на точці `c` вмісту, — обернене до
 * `focusAt`. Точка до першого рядка — початок, за останнім — кінець.
 */
export function scrollFor(t: Track, c: number): number {
  const { max, spot, first, last } = t;
  if (max <= 0 || last <= first) return 0;
  const { a, b, short } = edges(t);
  if (short) return clamp(((c - first) / (last - first)) * max, 0, max);
  if (a > 0 && c < spot + a) return clamp(((c - first) / (spot + a - first)) * a, 0, a);
  if (b > 0 && c > max - b + spot) return clamp(max - ((last - c) / (last - (max - b + spot))) * b, max - b, max);
  return clamp(c - spot, 0, max);
}
