/**
 * Риска від акорду до складу (`SONG-199`): у правці перед кожним акордом —
 * тонка червона лінія, що спускається в рядок слів під ним. Кожен з двох рядків
 * малює свою половину: акорди — від назви донизу, слова — згори до літер, — тож
 * літера, на яку припадає акорд, має риску й тоді, коли рядки перенеслись.
 *
 * Це підкладка — той самий текст, невидимий, під справжнім: він переноситься
 * там само, тож риска стоїть перед своїм символом без жодного виміру. Не
 * декорація Slate: межі її листків стояли б на стовпчиках, і кожна літера,
 * набрана перед ними, перекроювала б текст під екранною клавіатурою. Текст
 * підкладки — з `attr()`, а не вузлами: у скопійоване з форматуванням (копія
 * DOM) він не потрапляє.
 */
import { LINE_EM } from "./gutter";
import { SHEET_FONT } from "./sheetFont";

const INK = "rgba(220, 38, 38, 0.65)";
/** Скільки рядок паперу виступає над шрифтом і під ним, em: рядковий елемент нижчий за рядок. */
const EDGE = (LINE_EM - SHEET_FONT.boxEm) / 2;
/** Верх назви акорду й низ літер від верху шрифту, em. */
const [CAP, BASE] = [0.23, 1.03];
/** Слова: від верху рядка до низу літер. */
const OVER_LETTER = { top: `${-EDGE}em`, height: `${EDGE + BASE}em` };
/**
 * Акорди: від верху назви до слів. Рядок акордів, довгий на `length` символів,
 * не вліз і переноситься — лише вздовж назви: під нею вже не її літера.
 */
const fromChord = (length: number) => ({
  top: `${CAP}em`,
  height: `clamp(${BASE - CAP}em, (100cqw - ${length}ch + 1px) * 999, ${SHEET_FONT.boxEm + EDGE - CAP}em)`,
});

/** `at` — стовпчики акордів; `over` — це рядок акордів, інакше — слів. */
export function ChordGuides({ text, at, over }: { text: string; at: readonly number[]; over: boolean }) {
  // Акорд за кінцем слів — теж з рискою: пробіли в кінці рядка нічого не переносять.
  const full = text.padEnd(at[at.length - 1] + 1);
  const line = over ? fromChord(text.trimEnd().length) : OVER_LETTER;
  // Риска — на піксель лівіше символу, щоб не зливалась із літерою; підкладка ширша на той самий піксель, інакше на початку рядка її обрізало б.
  return (
    <div aria-hidden contentEditable={false} className="pointer-events-none absolute inset-0 -left-px -z-10 select-none overflow-clip pl-px text-transparent" style={{ containerType: "inline-size" }}>
      <Ghost text={full.slice(0, at[0])} />
      {at.map((from, i) => (
        <span key={from}>
          <span className="relative">
            <Ghost text={full[from]} />
            <span data-chord-guide={from} className="absolute -left-px w-px" style={{ background: INK, ...line }} />
          </span>
          <Ghost text={full.slice(from + 1, at[i + 1])} />
        </span>
      ))}
    </div>
  );
}

const Ghost = ({ text }: { text: string }) => <span data-text={text} className="before:content-[attr(data-text)]" />;
