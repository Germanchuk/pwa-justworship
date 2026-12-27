/**
 * Де закінчується один рядок акордів і починається наступний (`SONG-197`,
 * ADR-0031). Слова завжди починаються з першої позиції, тож рядок починається з
 * акорду, під яким співається його перший склад, а все, що звучить перед
 * ним, — кінець попереднього рядка акордів:
 *
 *   |Gm.                              |Gm. . . F . . . |
 *   /1 куплет:                        /1 куплет:
 *   . . F . . . |Eb   |Gm.      →     |Eb   |Gm.
 *   Є Ім'я, що рушить гори            Є Ім'я, що рушить гори
 *
 * Такт може йти крізь кінець рядка (`SONG-174`), тож часу пісні це не міняє —
 * лише від котрого рядка його лічать. Тому за межею їде все, що в цих рядках
 * стоїть у часі: таби й ударні, задуми, примітки. Склади — `sungTime.ts`.
 */
import { songBars, tickCols, type LineBars } from "./bars";
import { movePlansBorder } from "./dynamics";
import { readMeta } from "./meta";
import { carryNotes } from "./notes/move";
import { layout, lineAt, lineKind, textKind, textLine } from "./read";
import { splitLine } from "./rules/enter";
import { mergeLine } from "./rules/merge";
import type { Line, Song } from "./song";
import { moveStaffBorder } from "./staff";
import { eraseIn, insertIn, removeLine } from "./write";

/** «x2» у кінці рядка акордів: дописане за ним читалось би як повторене. */
const REPEATED = /\(?[xхXХ×]\d+\)?\s*$/;

const barsOf = (song: Song) => songBars(song, readMeta(song.doc).timeSignature);

/**
 * Рядок пісні, чиї акорди продовжує рядок `ln` (`SONG-174`): слова, порожні рядки й
 * структурні примітки між ними не рахуються. Немає такого — −1. Слова без тактів
 * (`SONG-182`) ним не стають: дописаний акорд дав би їм час.
 */
export function rowBefore(song: Song, ln: number): number {
  const rows = layout(song);
  const bars = barsOf(song);
  for (let i = ln - 1; i >= 0; i--) {
    const { chords, words, texts } = rows[i];
    if (lineKind(rows[i]) === "note" || !chords.trim()) continue;
    // Акорди давньої пісні ще не рядком тексту — дописувати нема куди.
    return chords.includes("|") && !REPEATED.test(chords) && (!words || (texts === 2 && bars[i].ticks)) ? i : -1;
  }
  return -1;
}

const isChords = (text: string) => textKind(text) === "chords";

/** Чи стоїть риска перед символом `at` рядка акордів: де вона тоді, а ні — сам `at`. */
const barBefore = (chords: string, at: number) => /\|\s*$/.exec(chords.slice(0, at))?.index ?? at;

/** Межа позначки на місці `offset` рядка акордів, який ріжуть на `cut`: між ними самі риски й пробіли — рівно на розрізі, щоб позначка не чіпляла сусіднього рядка. */
const markEdge = (chords: string, cut: number, offset: number) => (/^[\s|]*$/.test(chords.slice(Math.min(cut, offset), Math.max(cut, offset))) ? cut : offset);

/**
 * Слоти рядка `prev`, з яких може початись рядок `ln`, коли в `prev` співають до тіку
 * `busy`. Обидва шматки мають і далі читатись як акорди: з описки в акорді самі
 * крапки поруч роблять слова (`textKind`).
 */
function slotsFor(song: Song, prev: number, ln: number, busy: number) {
  const [from, to] = [lineAt(song, prev).chords, lineAt(song, ln).chords];
  const { knots, ticks } = barsOf(song)[prev];
  return Array.from(tickCols(knots), ([tick, col]) => ({ tick, col, bar: barBefore(from, col) })).filter(
    ({ tick, col, bar }) => tick >= busy && tick < ticks && (!from.slice(0, bar).trim() || isChords(from.slice(0, col).trimEnd())) && isChords(`${from.slice(bar)} ${to}`),
  );
}

/** Скільки тіків з кінця рядка `prev` може перейти в рядок `ln`, коли склади `prev` звучать до тіку `busy`. */
export function roomAtEnd(song: Song, prev: number, ln: number, busy: number): number {
  const { ticks } = barsOf(song)[prev];
  return ticks - Math.min(ticks, ...slotsFor(song, prev, ln, busy).map((s) => s.tick));
}

/** Час рядків `left` і `right` (з тактами `was`) поділено на `by` тіків далі: усе, що в ньому стоїть, — на місці. */
function moveBorder(song: Song, left: Line, right: Line, was: readonly [LineBars, LineBars], by: number) {
  movePlansBorder(song, left, right, was[0].ticks, by);
  moveStaffBorder(song, [left, right], was, by);
}

/**
 * Рядок `ln` починається пізніше — з символу `cut` його акордів (`by` тіків): що перед
 * ним, стає кінцем попереднього рядка акордів, а немає його — окремим рядком
 * акордів над цим. Над словами до `cut` — самі пробіли. Якийсь шматок сам уже не
 * читався б як акорди (описка) — рядок лишається цілим, і це `false`. Викликати в транзакції.
 */
export function startLater(song: Song, ln: number, cut: number, by: number): boolean {
  const cur = lineAt(song, ln);
  const bars = barsOf(song);
  const prev = rowBefore(song, ln);
  // Такт перед межею закінчився — риска стоїть і в кінці одного рядка, і на початку другого.
  const close = cur.chords[cut] === "|" ? " |" : "";
  const left = cur.chords.slice(0, cut).trimEnd();
  if (!isChords(cur.chords.slice(cut)) || (prev < 0 && !isChords(left + close))) return false;
  eraseIn(song, cur.first + 1, 0, cut);

  if (prev < 0) {
    splitLine(song, { line: cur.first, offset: cut });
    eraseIn(song, cur.first, left.length, cut);
    insertIn(song, { line: cur.first, offset: left.length }, close);
    moveBorder(song, textLine(song, cur.first).line, cur.line, [{ ...bars[ln], ticks: 0, parts: [] }, bars[ln]], by);
    return true;
  }

  const to = lineAt(song, prev);
  const base = to.chords.trimEnd();
  const closed = base.endsWith("|");
  const skip = (closed ? /^\s*\|?\s*/ : /^\s*/).exec(left)![0].length;
  const text = left.slice(skip) + close;
  // Крапки далі тягнуть останній акорд, а новий акорд має стати правіше за слова попереднього рядка, інакше вони зазвучать під ним.
  const dots = closed ? 0 : /^[.\s]*/.exec(text)![0].trimEnd().length;
  const chord = text.slice(dots).search(/[^\s|]/);
  const under = to.texts === 2 ? to.words.trimEnd().length : 0;
  const pad = chord < 0 ? 0 : Math.max(0, under - (base.length + 1 + dots + chord));

  const carry = carryNotes(song);
  eraseIn(song, to.first, base.length, to.chords.length);
  insertIn(song, { line: to.first, offset: base.length }, ` ${text}`);
  if (pad) insertIn(song, { line: to.first, offset: closed ? base.length - 1 : base.length + 1 + dots }, " ".repeat(pad));
  eraseIn(song, cur.first, 0, cut);
  carry(({ line, offset }, end) => {
    const edge = markEdge(cur.chords, cut, offset);
    if (line !== cur.first || (end ? edge > cut : edge >= cut)) return null;
    const at = Math.min(Math.max(edge - skip, 0), text.length);
    return { line: to.first, offset: base.length + 1 + at + (closed || at > dots || (at === dots && !end) ? pad : 0) };
  });
  moveBorder(song, to.line, cur.line, [bars[prev], bars[ln]], by);
  return true;
}

/**
 * Рядок `ln` починається раніше — не пізніше, ніж за `early` тіків до свого початку: кінець
 * попереднього рядка акордів `prev` стає його початком. Цілий акорд — цілим, а коли його вже
 * співають у попередньому (до тіку `busy`) чи з нього той починається, — з найближчої
 * крапки. Не лишилось у попередньому нічого — його рядок акордів зникає. Місце
 * складів над новим початком — пробіли. Повертає, на скільки тіків
 * рядок став довший. Викликати в транзакції.
 */
export function startEarlier(song: Song, prev: number, ln: number, early: number, busy: number): number {
  const [from, cur] = [lineAt(song, prev), lineAt(song, ln)];
  const bars = barsOf(song);
  const { ticks, blocks } = bars[prev];
  const free = slotsFor(song, prev, ln, busy).filter((s) => s.tick <= ticks - early);
  const chord = Math.max(...blocks.flatMap((b) => [b.from, b.to]).filter((t) => t <= ticks - early));
  const slot = free.find((s) => s.tick && s.tick === chord) ?? free[free.length - 1];
  // Акорди без часу перед першою рискою лишаються: у новому рядку вони збили б йому такти.
  const { bar } = slot;
  const all = !from.chords.slice(0, bar).trim();
  const cut = all ? 0 : bar;
  const kept = all ? 0 : from.chords.slice(0, bar < slot.col ? bar + 1 : bar).trimEnd().length;
  const moved = from.chords.slice(cut).trimEnd();
  const text = cur.chords.trimStart().startsWith("|") ? moved.replace(/\s*\|$/, "") : moved;

  // Перший акорд рядка перестане бути першим: щоб не різав слово, яке починалось ліворуч від нього, — рівно над його літеру.
  const { knots } = bars[ln];
  const lead = Math.max(0, tickCols(knots).get(0)! - cur.words.search(/\S/));

  const carry = carryNotes(song);
  insertIn(song, { line: cur.first + 1, offset: 0 }, " ".repeat(text.length + 1 + lead));
  if (lead) insertIn(song, { line: cur.first, offset: knots.find((k) => k.tick)!.char }, " ".repeat(lead));
  insertIn(song, { line: cur.first, offset: 0 }, `${text} `);
  eraseIn(song, from.first, kept, from.chords.length);
  carry(({ line, offset }, end) => {
    const edge = markEdge(from.chords, cut, offset);
    return line !== from.first || (end ? edge <= cut : edge < cut) ? null : { line: cur.first, offset: Math.min(edge - cut, text.length) };
  });
  moveBorder(song, from.line, cur.line, [bars[prev], bars[ln]], slot.tick - ticks);
  if (all) {
    if (cur.first === from.first + 1) mergeLine(song, cur.first);
    else if (from.first) removeLine(song, from.first);
  }
  return ticks - slot.tick;
}
