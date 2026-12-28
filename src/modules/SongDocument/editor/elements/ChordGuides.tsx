/**
 * Риска від акорду до складу (`SONG-199`): у правці перед кожним акордом —
 * тонка червона лінія, що спускається в рядок слів під ним. Кожен з двох рядків
 * малює свою половину: акорди — від назви донизу, слова — згори до літер.
 *
 * Це підкладка — той самий текст, невидимий, під справжнім: він переноситься
 * там само, тож риска стоїть перед своїм символом і в перенесеному рядку, без
 * жодного виміру. Не декорація Slate: межі її листків стояли б на стовпчиках, і
 * кожна літера, набрана перед ними, перекроювала б текст під екранною
 * клавіатурою. Текст підкладки — з `attr()`, а не вузлами: у скопійоване з
 * форматуванням (копія DOM) він не потрапляє.
 */
import { LINE_EM } from "./gutter";
import { SHEET_FONT } from "./sheetFont";

const INK = "rgba(220, 38, 38, 0.65)";
/** Верх рядка паперу від верху шрифту: рядковий елемент нижчий за рядок. */
const LINE_TOP = (SHEET_FONT.boxEm - LINE_EM) / 2;
/** Слова: від верху рядка до низу літер. */
const TO_WORD = { top: `${LINE_TOP}em`, height: "1.15em" };
/**
 * Акорди: від верху назви до слів — крізь перенесений хвіст рядка, якщо він є
 * (зайве обрізає підкладка). Акорд із самого хвоста стоїть уже не над своєю
 * літерою, тож униз не вказує: `end` — де він кінчається разом із рискою, від
 * якої його не відривають; не влазить у перший екранний рядок — висота нуль.
 */
const fromChord = (end: number) => ({ top: "0.23em", height: `clamp(0px, (100cqw - ${end}ch + 1px) * 999, 100vh)` });

/** `at` — стовпчики акордів; `over` — це рядок акордів, інакше — слів. */
export function ChordGuides({ text, at, over }: { text: string; at: readonly number[]; over: boolean }) {
  // Акорд за кінцем слів — теж з рискою: пробіли в кінці рядка нічого не переносять.
  const full = text.padEnd(at[at.length - 1] + 1);
  const endOf = (from: number) => from + full.slice(from).match(/^[^\s|]+\|*/)![0].length;
  return (
    <div aria-hidden contentEditable={false} className="pointer-events-none absolute inset-0 -z-10 select-none overflow-clip text-transparent" style={{ containerType: "inline-size" }}>
      <Ghost text={full.slice(0, at[0])} />
      {at.map((from, i) => (
        <span key={from}>
          <span className="relative">
            <Ghost text={full[from]} />
            <span data-chord-guide={from} className="absolute left-0 w-px" style={{ background: INK, ...(over ? fromChord(endOf(from)) : TO_WORD) }} />
          </span>
          <Ghost text={full.slice(from + 1, at[i + 1])} />
        </span>
      ))}
    </div>
  );
}

const Ghost = ({ text }: { text: string }) => <span data-text={text} className="before:content-[attr(data-text)]" />;
