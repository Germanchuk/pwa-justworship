/**
 * Розкладка рядка в Аркуші: які склади стоять під яким акордом (`SONG-18`,
 * ADR-0028). Часу Аркуш не показує, лише співвідношення: склад стоїть під
 * акордом, у межах якого звучить. Читає його `sungTime.ts`; тут — і зворотний
 * бік: склад зсунули в редакторі вокалу, тож Аркуш розсувається під нього.
 *
 *   | G | G |                              | G          | G              |
 *   Погляд здійми, бо вже йде наш Цар  →   Погляд здійми, бо вже йде наш Цар
 *
 * Тут міняються лише пробіли в акордах, а в словах — пробіли між словами й `_`
 * всередині слова (`SONG-177`): він потрібен там, де акорди над словом не
 * влазять. Скільки крапок у такту й де рядок починається — `rowBreak.ts`.
 */
import { tickCols, type LineBars } from "./bars";
import { lineAt, textLine } from "./read";
import type { Song } from "./song";
import type { Syllable } from "./sung";
import { insertIn } from "./write";

/**
 * Акорд рядка чи тиша між ними: з якого тіку й стовпчика. Останній — край: де
 * скінчився час. Рядок із затактом (`pickupSpan`) починається з акорду попереднього
 * рядка: його тік менший за 0.
 */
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

/** Чи лишився останній такт рядка акордів відкритим: він закриється в наступному. */
const isOpen = (chords: string, { knots }: LineBars) => knots.length > 0 && !chords.slice(knots[knots.length - 1].char - 1).replace(/^[^|]/, "").trim();

/**
 * Затакт (`SONG-200`): слова рядка `words` починаються ще перед його першим
 * акордом чи рискою, а такт попереднього рядка `above` туди ще йде, — отже, їх
 * співають під останнім акордом `above`. Цей акорд — у тіках і стовпчиках нижнього
 * рядка; `null` — рядок починається зі свого акорду чи з крапок.
 *
 *   |G                |G
 *   … наш Цар
 *                |Em
 *   Світло для світу          ← «Світло для сві» — під G
 */
export function pickupSpan(above: { chords: string; bars: LineBars }, chords: string, bars: LineBars, words: string): (ChordSpan & { above: ChordSpan }) | null {
  const col = bars.knots[0]?.char;
  if (col === undefined || chords[col] === "." || !words.trim() || words.search(/\S/) >= col) return null;
  if (chords.startsWith(" /")) return null; // «/F#» і без затакту стоїть з відступом: інакше це структурна примітка
  const spans = isOpen(above.chords, above.bars) ? chordSpans(above.chords, above.bars) : null;
  if (!spans) return null; // верхній рядок набрано довільно — співати під його акордом нічого не означає
  const last = spans[spans.length - 2];
  return { tick: last.tick - above.bars.ticks, col: 0, above: last };
}

/** Котрий акорд звучить у тік. */
export const chordAtTick = (spans: readonly ChordSpan[], tick: number) => Math.max(Math.min(spans.filter((s) => s.tick <= tick).length, spans.length - 1), 1) - 1;
/**
 * Під котрим акордом стати кожному складові, що починається о `times`: акорд стоїть
 * над складом, чий початок до нього найближчий (`SONG-200`, Вова 2026-12-29). Склад,
 * що випередив акорд, — теж під ним, якщо до свого він далі, а в самому акорді ближчого
 * немає. Акорд рівно між двома складами — над попереднім (Вова 2026-12-29). Склад
 * рівно між двома акордами — під правим, коли лівому лишається над чим стояти.
 */
export function chordsNearest(times: readonly number[], spans: readonly ChordSpan[]): number[] {
  const under = times.map((t) => chordAtTick(spans, t));
  /** Чи ближче складу `i` до акорду `n`, що вступає після нього, ніж до свого. */
  const leans = (i: number, n: number): boolean => {
    const [before, own] = [spans[n].tick - times[i], times[i] - spans[n - 1].tick];
    return before < own || (before === own && i > 0 && (under[i - 1] === n - 1 || (n > 1 && under[i - 1] === n - 2 && spans[n - 1].tick - times[i - 1] <= own && leans(i - 1, n - 1))));
  };
  // Справа наліво: склад, який забрав ближчий акорд, для попереднього вже не його.
  for (let n = spans.length - 2; n > 0; n--) {
    const { tick } = spans[n];
    const early = under.lastIndexOf(n - 1);
    const before = tick - times[early];
    const after = (times[under.indexOf(n)] ?? Infinity) - tick;
    if (early >= 0 && before <= after && leans(early, n)) under[early] = n;
  }
  return under;
}

/**
 * Під котрим акордом кожен склад рядка (`SONG-182`): під тим, що над його
 * першою літерою. Що перед першим акордом — під ним, що за краєм — під останнім.
 */
export const chordsOver = (syllables: readonly Pick<Syllable, "first">[], spans: readonly ChordSpan[]) =>
  syllables.map(({ first }) => Math.min(Math.max(spans.filter((s) => s.col <= first).length, 1), spans.length - 1) - 1);

/** Вставити `add` пробілів перед символом `at` рядка акордів. */
export type Pad = { at: number; add: number };
/** Правка слів: перед символом `at` прибрати `cut` символів і вставити `add`. */
type SpaceEdit = { at: number; cut: number; add: string };
const resize = (at: number, was: number, now: number, char: string): SpaceEdit[] =>
  was === now ? [] : [{ at, cut: Math.max(was - now, 0), add: char.repeat(Math.max(now - was, 0)) }];

/**
 * Як розсунути рядок, щоб склади стали під акорди своїх часів `times`. Акорди вже
 * записано найкоротше (`rowBreak.ts`), тож тут лише додаються пробіли — перед
 * наступним акордом, коли інакше він став би над чужим складом. Перший склад
 * акорду стає рівно під ним, решта йдуть за ним. Рядок слів починається з першої
 * позиції, а коли рядок акордів відкриває риска — з другої: пробіл стоїть під нею,
 * а склад — рівно під акордом (`SONG-197`).
 *
 * `spans` і `times` — у тіках рядка `chords`; `syllables` — у словах, як вони є.
 * `fresh` — з якого акорду рядок записано заново: лівіше все лишається, де було.
 */
export function layOut(chords: string, words: string, spans: readonly ChordSpan[], syllables: readonly Syllable[], times: readonly number[], fresh = 0) {
  // Лівіше за `fresh` склади стоять, як стояли: там Аркуш уже комусь вирівняно.
  const stood = chordsOver(syllables, spans);
  const under = chordsNearest(times, spans).map((n, i) => (n < fresh ? Math.min(stood[i], fresh - 1) : n));
  const edits: { chords: Pad[]; words: SpaceEdit[] } = { chords: [], words: [] };
  // Вирівнювання перед складом: перед першим — від початку рядка, далі — пробіли, крім одного, чи `_`.
  const pads = syllables.map(({ from }, i) => {
    if (!i) return { at: words.search(/\S/), char: " ", size: words.search(/\S/) };
    const run = /( +|_+)$/.exec(words.slice(0, from))?.[0] ?? "";
    return run.startsWith(" ") ? { at: from, char: " ", size: run.length - 1 } : { at: from, char: "_", size: run.length };
  });
  /** Місце, яке займає написане між вирівнюваннями складів `i` і `i + 1`. */
  const width = (i: number) => (i + 1 < syllables.length ? syllables[i + 1].from - pads[i + 1].size : words.length) - syllables[i].from;

  let i = 0;
  let col = spans[0].col; // де тепер починається акорд
  let end = syllables[0].from - pads[0].size; // де скінчилось написане перед складом `i`
  let letters = 0; // те саме без пробілу після слова
  /** Де стати складу `i` під акордом `n`: першому — рівно під ним, решті — слідом. */
  const place = (n: number) => {
    if (n < fresh) return i ? Math.max(end, col + syllables[i].from - spans[n].col) : pads[0].size + end;
    if (!n && !i) return Math.max(end, Math.min(col, 1)); // пробіл — лише під рискою
    return under[i - 1] !== n ? Math.max(end, col) : end;
  };
  for (let n = 0; n + 1 < spans.length; n++) {
    const piece = chords.slice(spans[n].col, spans[n + 1].col);
    let room = piece.length;
    while (under[i] === n) {
      const at = place(n);
      room = Math.max(room, at - col + 1);
      edits.words.push(...resize(pads[i].at, pads[i].size, at - end, pads[i].char));
      const from = syllables[i].from;
      letters = at + words.slice(from, from + width(i)).trimEnd().length;
      end = at + width(i++);
    }
    // За останнім акордом розсувати нема чого: усе, що правіше, — і так під ним.
    if (n + 2 === spans.length) break;
    // Наступний акорд — не над цим складом; починається з ним свій — ще й пробіл перед тим.
    if (n + 1 >= fresh) room = Math.max(room, (under[i] === n + 1 ? end : letters) - col);
    if (room > piece.length) {
      edits.chords.push({ at: spans[n].col + piece.length - /[\s|]*$/.exec(piece)![0].length, add: room - piece.length });
    }
    col += room;
  }
  return edits;
}

/** Чи розкладає застосунок рядок пісні під час складів: рядки без тактів і набрані довільно лишаються, як їх набрали. */
export function isLaidOut(song: Song, ln: number, spans: readonly ChordSpan[] | null): boolean {
  const { words, texts } = lineAt(song, ln);
  // «  /Приспів»: без відступу це вже структурна примітка, а не слова.
  return !!spans && texts === 2 && !/^\s+\//.test(words);
}

/** Записати правки слів рядка пісні `ln` (у транзакції). */
export function respellWords(song: Song, ln: number, edits: readonly SpaceEdit[]) {
  const tl = lineAt(song, ln).first + 1;
  const base = textLine(song, tl).at + 1;
  // Справа наліво — решта місць лишається чинною.
  for (const { at, cut, add } of [...edits].reverse()) {
    if (cut) song.text.delete(base + at - cut, cut);
    if (add) insertIn(song, { line: tl, offset: at }, add);
  }
}
