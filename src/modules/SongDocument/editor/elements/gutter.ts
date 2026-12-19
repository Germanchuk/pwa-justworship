/**
 * Поле рядка: кожна доріжка — слова, акорди, вигуки, таби, кахон,
 * прямокутники — починається з однієї лінії (як поле в зошиті). До лінії —
 * своє кожної доріжки, що не прокручується: назви струн і ударів, кнопка
 * довжини рядка; смужка динаміки — перед словами й акордами.
 */
import type { CSSProperties } from "react";

export const GUTTER = 24;
/** Висота рядка паперу, в em шрифту рядка (16 px → 25,6 px). */
export const LINE_EM = 1.6;
/** Де стоїть лінія поля (1 px завширшки) від лівого краю доріжки. */
export const MARGIN_X = GUTTER - 2;
const MARGIN_INK = "rgba(220, 38, 38, 0.2)";
/** Лінія поля — фоном доріжки: доріжки рядка складають її суцільною. */
export const MARGIN_LINE: CSSProperties = {
  backgroundImage: `linear-gradient(${MARGIN_INK}, ${MARGIN_INK})`,
  backgroundSize: "1px 100%",
  backgroundPosition: `${MARGIN_X}px 0`,
  backgroundRepeat: "no-repeat",
};
