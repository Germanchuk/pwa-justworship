import { LINE_EM } from "./gutter";

/**
 * Шрифт Аркуша — слова, акорди й структурні примітки (`SONG-161`). Повернутись
 * до попереднього вигляду — `SHEET_FONT = SHEET_FONTS.manrope`, більше нічого.
 */
type SheetFont = {
  family: string;
  /** Кегль слів, px. */
  wordsPx: number;
  /** Кегль решти: акорди, структурні примітки, порожні рядки. */
  restPx: number;
  /** Висота шрифту (ascent + descent), em — нею браузер малює фон рядкового елемента (`Leaf`). */
  boxEm: number;
};

const SHEET_FONTS = {
  /** До 2026-12-25: шрифт усього застосунку, слова крупніші за акорди. */
  manrope: { family: "inherit", wordsPx: 18, restPx: 16, boxEm: 1.375 },
  /** Перший моноширинний: широкий (0,6 em) — рядки частіше переносились. */
  jetbrains: { family: '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace', wordsPx: 16, restPx: 16, boxEm: 1.32 },
  /** Вужчий моноширинний (0,5 em): `index.css` вантажить лише стиснуте накреслення, `wdth` 62.5. */
  notoCondensed: { family: '"Noto Sans Mono", ui-monospace, Menlo, Consolas, monospace', wordsPx: 18, restPx: 18, boxEm: 1.362 },
} satisfies Record<string, SheetFont>;

export const SHEET_FONT: SheetFont = SHEET_FONTS.notoCondensed;

/**
 * Фон рядкового елемента — лише висота шрифту (`boxEm`, менша за рядок), тож над і під підсвіткою
 * лишалися смужки паперу й вона не зливалась із карткою примітки над рядком (`NOTE-55`). Відступ на
 * половину інтерліньяжу дотягує її до країв рядка; розкладки рядкові відступи не змінюють.
 */
export const FILL_LINE = `calc((${LINE_EM}em - ${SHEET_FONT.boxEm}em) / 2)`;
