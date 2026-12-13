/**
 * Спільне для редактора для Акіма, що не компонент (швидке оновлення Vite хоче
 * в файлах компонентів лише компоненти): геометрія такту й слова.
 */

/** Такт (`TabStaff`): поле назв струн ліворуч, відступи всередині такту, зсув знака від початку його часу. */
export const GUT = 18;
export const PAD = 8;
export const HALF = 9;

/** Лівий край часу `t` (від початку такту) серед `ticks` тіків такту — `calc` від ширини такту. */
export const x = (t: number, ticks: number, plus = 0) => `calc(${GUT + PAD + plus}px + (100% - ${GUT + 2 * PAD}px) * ${t / ticks})`;
/** Ширина проміжку `dt` тіків. */
export const w = (dt: number, ticks: number) => `calc((100% - ${GUT + 2 * PAD}px) * ${dt / ticks})`;
/** Голка програвання на тіку `t` такту з `ticks` тіків — там, де стоять знаки нот. */
export const needleLeft = (t: number, ticks: number) => x(t, ticks, HALF);

/** «1 такт», «3 такти», «5 тактів». */
export function barsWord(n: number) {
  const [d, h] = [n % 10, n % 100];
  return `${n} ${d === 1 && h !== 11 ? "такт" : d >= 2 && d <= 4 && (h < 12 || h > 14) ? "такти" : "тактів"}`;
}
