/**
 * Розкладка рядка в Аркуші: які склади стоять під яким акордом (`SONG-18`,
 * ADR-0028). Часу Аркуш не показує, лише співвідношення: склад стоїть під
 * акордом, у межах якого звучить. Читає його `sungTime.ts`; тут — і зворотний
 * бік: склад зсунули в редакторі вокалу, тож Аркуш розсувається під нього.
 *
 *   | G | G |                              | G          | G              |
 *   Погляд здійми, бо вже йде наш Цар  →   Погляд здійми, бо вже йде наш Цар
 *
 * Міняються лише пробіли в акордах, а в словах — пробіли між словами й `_`
 * всередині слова (`SONG-177`): він потрібен там, де акорди над словом не
 * влазять. Літер і акордів розкладка не чіпає, тож і тактів теж.
 *
 * Слова починаються з першої позиції рядка (`SONG-197`). Коли перший склад — не
 * під першим акордом, рядок має починатися далі: `layOut` каже, з якого символу
 * (`cut`), а розрізає там `rowBreak.ts`.
 */
import { tickCols, type LineBars } from "./bars";
import { lineAt, textLine } from "./read";
import type { Song } from "./song";
import type { Syllable } from "./sung";
import { insertIn } from "./write";

/** Акорд рядка чи тиша між ними: з якого тіку й стовпчика. Останній — край: де скінчився час. */
export type ChordSpan = { tick: number; col: number };

/**
 * Акорди рядка в часі й у стовпчиках. `null` — перед тактами стоять акорди без
 * часу: рядок набрано довільно, і місце складів у ньому нічого не означає.
 */
export function chordSpans(chords: string, { ticks, knots, blocks }: LineBars): ChordSpan[] | null {
  if (!ticks || /[^\s|]/.test(chords.slice(0, knots[0].char))) return null;
  const cols = tickCols(knots);
  // Такт не закрито в цьому рядку — під останнім акордом усе до кінця рядка.
  if (!chords.slice(0, cols.get(ticks)).endsWith("|")) cols.set(ticks, Infinity);
  return [...new Set([0, ...blocks.flatMap((b) => [b.from, b.to]), ticks])].sort((a, b) => a - b).map((tick) => ({ tick, col: cols.get(tick)! }));
}

/** Котрий акорд звучить у тік. */
export const chordAtTick = (spans: readonly ChordSpan[], tick: number) => Math.min(spans.filter((s) => s.tick <= tick).length, spans.length - 1) - 1;
/**
 * Під котрим акордом кожен склад рядка (`SONG-182`): під тим, що над його
 * першою літерою. Що перед першим акордом — під ним, що за краєм — під останнім.
 */
export const chordsOver = (syllables: readonly Pick<Syllable, "first">[], spans: readonly ChordSpan[]) =>
  syllables.map(({ first }) => Math.min(Math.max(spans.filter((s) => s.col <= first).length, 1), spans.length - 1) - 1);

/** Правка пробілів: перед символом `at` прибрати `cut` символів і вставити `add`. */
type SpaceEdit = { at: number; cut: number; add: string };
const resize = (at: number, was: number, now: number, char: string): SpaceEdit[] =>
  was === now ? [] : [{ at, cut: Math.max(was - now, 0), add: char.repeat(Math.max(now - was, 0)) }];

/**
 * Що змінити в рядку, щоб склади стали під акорди своїх часів `times`; усі вже
 * там — нічого. Розкладаються заново лише акорди, у яких склади змінились:
 * перший склад акорду стає рівно під ним, решта йдуть за ним, а зайві пробіли
 * зникають. Інші акорди лишаються, як їх набрали.
 *
 * `cut` — символ розкладеного рядка, з якого він має починатися: риска чи акорд, під
 * яким перший склад. З нього ж починаються й слова, а все ліворуч — без слів.
 */
export function layOut(chords: string, words: string, spans: readonly ChordSpan[], syllables: readonly Syllable[], times: readonly number[]) {
  const under = times.map((t) => chordAtTick(spans, t));
  const now = chordsOver(syllables, spans);
  const fresh = new Set(under.flatMap((n, i) => (n === now[i] ? [] : [n, now[i]])));
  const edits: { chords: SpaceEdit[]; words: SpaceEdit[]; cut: number } = { chords: [], words: [], cut: 0 };

  // Вирівнювання перед складом: перед першим — від початку рядка, далі — пробіли, крім одного, чи `_`.
  const pads = syllables.map(({ from }, i) => {
    if (!i) return { at: words.search(/\S/), char: " ", size: words.search(/\S/) };
    const run = /( +|_+)$/.exec(words.slice(0, from))?.[0] ?? "";
    return run.startsWith(" ") ? { at: from, char: " ", size: run.length - 1 } : { at: from, char: "_", size: run.length };
  });
  /** Акорд, з якого рядок почнеться. */
  const start = under[0];
  if (start || pads[0].size) fresh.add(start);
  if (!fresh.size) return edits;
  /** Місце, яке займає написане між вирівнюваннями складів `i` і `i + 1`. */
  const width = (i: number) => (i + 1 < syllables.length ? syllables[i + 1].from - pads[i + 1].size : words.length) - syllables[i].from;

  let i = 0;
  let col = spans[0].col; // де тепер починається акорд
  let end = syllables[0].from - pads[0].size; // де скінчилось написане перед складом `i`
  let letters = 0; // те саме без пробілу після слова
  const put = (at: number) => {
    edits.words.push(...resize(pads[i].at, pads[i].size, at - end, pads[i].char));
    const from = syllables[i].from;
    letters = at + words.slice(from, from + width(i)).trimEnd().length;
    end = at + width(i++);
  };
  for (let n = 0; n + 1 < spans.length; n++) {
    const open = spans[n + 1].col === Infinity; // край незакритого такту: розсувати нема чого
    const piece = chords.slice(spans[n].col, spans[n + 1].col);
    const tight = fresh.has(n) || n < start; // акорди перед початком рядка слів над собою не мають
    let room = tight ? squeezed(piece).length : piece.length;
    // Риска перед першим акордом рядка — теж його початок.
    if (n + 1 === start) edits.cut = col + room - (/\|\s*$/.exec(squeezed(piece))?.[0].length ?? 0);
    while (under[i] === n) {
      const was = syllables[i].from - spans[n].col;
      const at = i ? Math.max(end, fresh.has(n) ? (n > start ? col : 0) : col + was) : edits.cut + end;
      room = Math.max(room, at - col + 1);
      put(at);
    }
    // Наступний акорд — не раніше, ніж скінчиться склад; починається з ним свій — і пробіл перед тим.
    const starts = n >= start && under[i] === n + 1 && (fresh.has(n) || fresh.has(n + 1) || syllables[i].from === spans[n + 1].col);
    if (starts) room = Math.max(room, end - col);
    else if (fresh.has(n) && n >= start && n + 2 < spans.length) room = Math.max(room, letters - col);
    if (!open) edits.chords.push(...respace(piece, room, tight).map((e) => ({ ...e, at: e.at + spans[n].col })));
    col += room;
  }
  return edits;
}

/** Шматок рядка акордів без зайвих пробілів. */
const squeezed = (piece: string) => piece.replace(/ {2,}/g, " ");

/** Розтягнути шматок рядка акордів на `room` символів: пробіли — після акордів і крапок, щоб долі були однаково широкі. */
function respace(piece: string, room: number, fresh: boolean): SpaceEdit[] {
  const slots = Array.from(piece.matchAll(/([^\s|.]+|\.)([\s|]*)/g), (m) => ({ end: m.index + m[1].length, gap: m[2], width: (fresh ? squeezed(m[0]) : m[0]).length, add: 0 }));
  for (let left = room - slots.reduce((sum, s) => sum + s.width, 0); left > 0; left--) {
    slots.reduce((a, b) => (b.width + b.add < a.width + a.add ? b : a)).add++;
  }
  return slots.flatMap(({ end, gap, add }) => {
    const runs = Array.from(gap.matchAll(/ +/g), (m) => ({ at: end + m.index + m[0].length, size: m[0].length, first: !m.index }));
    if (!runs[0]?.first) runs.unshift({ at: end, size: 0, first: true });
    return runs.flatMap(({ at, size, first }) => resize(at, size, (fresh ? Math.min(size, 1) : size) + (first ? add : 0), " "));
  });
}

/**
 * Розкласти рядок пісні `ln` під часи його складів (у транзакції). Рядків без
 * тактів і набраних довільно не чіпає: там місце нічого не означає. Повертає,
 * з якого символу рядок має починатися (`layOut`).
 */
export function laySheet(song: Song, ln: number, bars: LineBars, syllables: readonly Syllable[], times: readonly number[]): number {
  const { chords, words, first, texts } = lineAt(song, ln);
  const spans = chordSpans(chords, bars);
  // «  /Приспів»: без відступу це вже структурна примітка, а не слова.
  if (!spans || !syllables.length || texts < 2 || /^\s+\//.test(words)) return 0;
  const edits = layOut(chords, words, spans, syllables, times);
  // Знизу вгору і справа наліво — решта місць лишається чинною.
  respell(song, first + 1, edits.words);
  respell(song, first, edits.chords);
  return edits.cut;
}

function respell(song: Song, tl: number, edits: readonly SpaceEdit[]) {
  const base = textLine(song, tl).at + 1;
  for (const { at, cut, add } of [...edits].reverse()) {
    if (cut) song.text.delete(base + at - cut, cut);
    if (add) insertIn(song, { line: tl, offset: at }, add);
  }
}
