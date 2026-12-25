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
  /** Моноширинний: символ акорду стоїть рівно над символом слів, тож і кегль один. */
  mono: { family: '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace', wordsPx: 16, restPx: 16, boxEm: 1.32 },
} satisfies Record<string, SheetFont>;

export const SHEET_FONT: SheetFont = SHEET_FONTS.mono;
