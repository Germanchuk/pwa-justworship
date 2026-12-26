/**
 * Символи тексту: у читанні позначене приміткою — підсвічене її кольором
 * (кілька позначок на одному місці — шарами, видно всі, `NOTE-11`); у правці
 * будь-яке позначене — сірим якорем (`NOTE-15`); «/» структурної примітки —
 * приглушений; такти акордів, що займають час, — акцентним (`timed`,
 * `SONG-132`), такти з помилкою в правці — червоною хвилею (`barIssue`,
 * `SONG-36`); символ вирівнювання `___` без акордів (`DISP-13`) і знак складу в
 * читанні разом із пробілом акордів над ним (`SONG-189`) — нульового розміру
 * (`pad`); у правці знак складу приглушений (`cut`).
 *
 * Капо в читанні (`KEY-20`): акорд, що транспонується, лишається текстом пісні,
 * лише нульового розміру (`capoHide`), а його нова назва (`capo`, на першому
 * символі) стоїть перед ним справжнім текстом — острівцем, якого Slate не
 * рахує в позиціях. Рядок такий самий щільний, як без капо, а виділення,
 * тап і позначки лягають на самі акорди; точка в назві — її акорд
 * (`data-capo-from`/`-to`, `NotesTools`). Транспоновані — своїм кольором.
 *
 * Декорація примітки — окремий ключ `n:<id>` (колір): Slate зливає пропи
 * накладених декорацій в один листок, і спільний ключ лишив би лише одну.
 * Якір — просто `anchored`: сірий один, хоч би скільки позначок під ним.
 * `data-notes` — id позначок під символом: тап по ньому обирає їх.
 */
import { RenderLeafProps } from "slate-react";
import { cn } from "@/lib/utils";
import { isStrike, OTHERS_NEUTRAL_COLOR, STRIKE_INK, textMarkBg } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/colors";
import { chordInk } from "../chordInk";
import { LINE_EM } from "./gutter";
import { SHEET_FONT } from "./sheetFont";

export const NOTE_KEY = "n:";
/**
 * Фон рядкового елемента — лише висота шрифту (`SHEET_FONT.boxEm`, менша за рядок), тож над і під
 * підсвіткою лишалися смужки паперу й вона не зливалась із карткою примітки над рядком (`NOTE-55`).
 * Відступ на половину інтерліньяжу дотягує її до країв рядка; розкладки рядкові відступи не змінюють.
 */
const FILL_LINE = `calc((${LINE_EM}em - ${SHEET_FONT.boxEm}em) / 2)`;

export function Leaf({ attributes, children, leaf }: RenderLeafProps) {
  const props = leaf as unknown as Record<string, unknown>;
  const marks = Object.keys(props).filter((k) => k.startsWith(NOTE_KEY));
  const colors = marks.map((k) => props[k] as string);
  const capo = typeof props.capo === "string" ? props.capo : undefined;
  const style: React.CSSProperties = {};
  if (props.slash) style.opacity = 0.35;
  if (props.cut) style.opacity = 0.5;
  if (props.timed) style.color = chordInk(true, !!props.transposed);
  if (colors.some(isStrike)) {
    style.textDecoration = "line-through";
    style.textDecorationColor = STRIKE_INK;
    style.textDecorationThickness = 2;
  }
  const fills = [...colors.filter((c) => !isStrike(c)), ...(props.anchored ? [OTHERS_NEUTRAL_COLOR] : [])].map(textMarkBg);
  if (fills.length) {
    style.background = fills.map((c) => `linear-gradient(${c}, ${c})`).join(", ");
    style.paddingBlock = FILL_LINE;
  }
  return (
    <span
      {...attributes}
      style={style}
      className={cn((props.capoHide || props.pad) && "text-hide", props.barIssue && "bar-invalid") || undefined}
      data-pad={props.pad ? "" : undefined}
      data-notes={marks.length ? marks.map((k) => k.slice(NOTE_KEY.length)).join(" ") : undefined}
    >
      {capo && (
        <span
          contentEditable={false}
          data-capo-name=""
          data-capo-from={props.capoFrom as number}
          data-capo-to={props.capoTo as number}
          style={{ color: chordInk(!!props.timed, true) }}
        >
          {capo}
        </span>
      )}
      {children}
    </span>
  );
}
