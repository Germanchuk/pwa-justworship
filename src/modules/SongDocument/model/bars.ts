/**
 * Такти рядків акордів — звідки рядок пісні бере довжину (`SONG-93`,
 * `SONG-131`, Герман 2026-12-10). Розбирає той самий лексер, що й звучання
 * тактів (`analyzeChain`, синтаксис `SONG-29`–`SONG-46`): такт — лише між двома
 * рисками й триває свій розмір; акорди поза тактами тривалості не мають.
 * Рядок без жодного такту — нульової довжини: часу не займає (у смузі — мертва
 * зона, `SONG-133`).
 *
 * Такт може йти **крізь кінець рядка** (`SONG-174`, ADR-0026): рядки акордів з
 * `|`, що йдуть один за одним, — один ланцюжок, а кожен рядок триває свою
 * частину такту (`BarPart`). Слова, порожні рядки й структурні примітки
 * ланцюжка не рвуть, рядок акордів без `|` — рве.
 *
 * Що займає час, те й яскраве (`SONG-132`): такти між рисками, крім `!` і
 * хвоста після нього (`SONG-46`) та тактів, де нічого не звучить (`SONG-45`).
 */
import * as Y from "yjs";
import { analyzeChain, isBarOff, isCleanDivision, tokenizeChordLine, type ChainBar, type ChainToken } from "#modules/SingleSong/services/songChords/chordLineToProgressionMapWithKeys";
import { SILENCE_MARK } from "#utils/chordSyntax";
import { pulseTicks } from "./cells";
import { memoOnDoc } from "./memo";
import { isChordName, isChordToken, layoutOf, lineKind } from "./read";
import type { Line, Song } from "./song";

/**
 * Такт пісні: скільки триває (тіки позначок) і його частини по рядках — зазвичай
 * одна. `even` — ділиться чисто й звучить увесь: той самий такт можна записати
 * іншою кількістю слотів (`rowBreak.ts`).
 */
export type SongBar = { ticks: number; parts: BarPart[]; even: boolean };
/** Частина такту в рядку пісні `ln`: від тіку рядка `at`; у самому такті — `[from, to)`. */
export type BarPart = { bar: SongBar; ln: number; at: number; from: number; to: number };

/** Вузол часу в рядку акордів: тік від початку рядка й символ, що на ньому стоїть. */
export type ChordKnot = { tick: number; char: number };

/**
 * Акорд блоком у часі (смуга, Герман 2026-12-18): `from`–`to` — тіки від
 * початку рядка, `charFrom`–`charTo` — акорд із крапками, що його тягнуть, у
 * тексті рядка (туди лягають позначки приміток). `tail` — акорд почався в
 * попередньому рядку, тут лише його крапки; `runs` — тягнеться в наступний.
 */
export type ChordBlock = { name: string; from: number; to: number; charFrom: number; charTo: number; tail?: boolean; runs?: boolean };

/** Усе, що такти кажуть про рядок пісні. */
export type LineBars = {
  /** Довжина рядка в тіках; 0 — часу не займає. */
  ticks: number;
  parts: BarPart[];
  /**
   * Час рядка акордів у символах (ADR-0023): риски й початок і кінець кожного
   * слота тактів, що займають час. Між сусідніми вузлами і час, і символи
   * лінійні, тож місце в акордах ↔ доля переводиться точно. За символом — у
   * порядку тексту; на одному тіку може стояти кілька вузлів (кінець слота,
   * риска, наступний акорд).
   */
  knots: ChordKnot[];
  /**
   * Акорди блоками: акорд разом із крапками після нього (`SONG-30`). Тиша `_` і
   * крапки на початку такту блоку не дають (`SONG-34`, `SONG-35`); через риску
   * акорд не тягнеться — у кожному такті свій блок, а через кінець рядка
   * посеред такту — тягнеться.
   */
  blocks: ChordBlock[];
  /** Символи `[від, до)`, що займають час, — від риски до риски, а в такті з `!` — до останнього слота, що звучить. */
  timed: [number, number][];
  /** Символи тактів із помилкою (`SONG-36`): нечистий поділ, такт без звуку, відкритий край, нерозпізнаний акорд. */
  issues: [number, number][];
};

/** Долей у такті — чисельник розміру (`4/4` → 4, `6/8` → 6). */
export const pulsesPerBar = (timeSignature: string) => {
  const n = Number(timeSignature.split("/")[0]);
  return n > 0 ? n : 4;
};

const emptyLine = (): LineBars => ({ ticks: 0, parts: [], knots: [], blocks: [], timed: [], issues: [] });

/** З яких символів рядка починаються назви акордів — у тактах чи поза ними (`SONG-199`). */
export const chordStarts = (chords: string): number[] => tokenizeChordLine(chords).flatMap((tk) => (isChordName(tk.token) ? [tk.charStart] : []));

/** Символи, які токени займають у кожному своєму рядку: номер рядка ланцюжка → `[від, до)`. */
function extents(tokens: readonly (ChainToken | null)[]) {
  const out = new Map<number, [number, number]>();
  for (const tk of tokens) {
    if (!tk) continue;
    const was = out.get(tk.line);
    out.set(tk.line, was ? [Math.min(was[0], tk.charStart), Math.max(was[1], tk.charEnd)] : [tk.charStart, tk.charEnd]);
  }
  return out;
}

/** Такти рядків акордів `texts` (порожній — рядок без акордів: ланцюжка не рве), за номером рядка. */
export function barsOfTexts(texts: readonly string[], timeSignature: string): LineBars[] {
  const out = texts.map(emptyLine);
  let chain: number[] = [];
  const close = () => {
    if (chain.length) readChain(chain, texts, timeSignature, out);
    chain = [];
  };
  texts.forEach((text, ln) => {
    if (text.includes("|")) chain.push(ln);
    else if (text.trim()) close();
  });
  close();
  return out;
}

function readChain(chain: readonly number[], texts: readonly string[], timeSignature: string, out: LineBars[]) {
  const pulses = pulsesPerBar(timeSignature);
  for (const bar of analyzeChain(chain.map((ln) => texts[ln]), pulses)) {
    if (!bar.closed || isBarOff(bar, pulses) || bar.tokens.some((tk) => !isChordToken(tk.token))) {
      const slots = [...bar.tokens, ...bar.silentTail];
      const written = new Set(slots.map((tk) => tk.line));
      // Риска, що стоїть у рядку сама, — межа сусіднього такту, а не частина помилки.
      extents([bar.opener, ...slots, bar.closer]).forEach((span, i) => (!slots.length || written.has(i)) && out[chain[i]].issues.push(span));
    }
    if (bar.closed && bar.length > 0) addTimed(bar, chain, pulseTicks(timeSignature), !bar.marked && isCleanDivision(bar.slotCount, pulses), out);
  }
}

function addTimed(bar: ChainBar, chain: readonly number[], perPulse: number, even: boolean, out: LineBars[]) {
  const tickOf = (slot: number) => Math.round(slot * bar.slotSize * perPulse);
  const { tokens, opener } = bar;
  const closer = bar.marked ? null : bar.closer;
  const songBar: SongBar = { ticks: tickOf(tokens.length), parts: [], even };
  const chars = extents([opener, ...tokens, closer]);
  chars.forEach((span, i) => out[chain[i]].timed.push(span));

  let open: ChordBlock | null = null;
  for (let first = 0; first < tokens.length; ) {
    const line = tokens[first].line;
    let last = first;
    while (tokens[last + 1]?.line === line) last++;
    const row = out[chain[line]];
    const part: BarPart = { bar: songBar, ln: chain[line], at: row.ticks, from: tickOf(first), to: tickOf(last + 1) };
    songBar.parts.push(part);
    row.parts.push(part);
    row.ticks += part.to - part.from;
    const inLine = (slot: number) => part.at + tickOf(slot) - part.from;
    const [charFrom, charTo] = chars.get(line)!;

    row.knots.push({ tick: part.at, char: charFrom });
    for (let i = first; i <= last; i++) {
      const tk = tokens[i];
      const [from, to] = [inLine(i), inLine(i + 1)];
      row.knots.push({ tick: from, char: tk.charStart }, { tick: to, char: tk.charEnd });
      if (tk.token !== ".") {
        open = tk.token === SILENCE_MARK ? null : { name: tk.token, from, to, charFrom: tk.charStart, charTo: tk.charEnd };
        if (open) row.blocks.push(open);
      } else if (open && i === first) {
        // Крапки на початку рядка-продовження тягнуть акорд із попереднього рядка.
        open.runs = true;
        open = { name: open.name, from, to, charFrom: tk.charStart, charTo: tk.charEnd, tail: true };
        row.blocks.push(open);
      } else if (open) Object.assign(open, { to, charTo: tk.charEnd });
    }
    row.knots.push({ tick: row.ticks, char: charTo });
    row.knots.sort((a, b) => a.char - b.char || a.tick - b.tick);
    first = last + 1;
  }
}

/** Такти всіх рядків пісні, за номером рядка пісні. Запам'ятовано на ревізію документа. */
export const songBars = (song: Song, timeSignature: string): LineBars[] => barsOfSong(song.text, timeSignature);

const barsOfSong = memoOnDoc((text: Y.Text, timeSignature: string) =>
  barsOfTexts(
    layoutOf(text).map((l) => (lineKind(l) === "note" ? "" : l.chords)),
    timeSignature,
  ),
);

/** Такти рядка пісні за його головним маркером; маркер не головний чи не в пісні — порожньо. */
export function lineBars(line: Line, timeSignature: string): LineBars {
  const text = line.doc?.getText("song");
  return (text && byLine(text, timeSignature).get(line)) || NO_BARS;
}

const NO_BARS = emptyLine();
const byLine = memoOnDoc((text: Y.Text, timeSignature: string) => {
  const bars = barsOfSong(text, timeSignature);
  return new Map(layoutOf(text).map((l, ln) => [l.line, bars[ln]] as const));
});

/**
 * Стовпчик, з якого починається кожен тік рядка акордів. На одному тіку стоять
 * кінець слота, риска й наступний слот; початок останнього — найправіший.
 */
export function tickCols(knots: readonly ChordKnot[]): Map<number, number> {
  const cols = new Map<number, number>();
  knots.forEach(({ tick, char }) => cols.set(tick, Math.max(char, cols.get(tick) ?? 0)));
  return cols;
}

/** Частина такту, на яку припадає тік рядка `tick`; за кінцем — остання, рядок без тактів — `undefined`. */
export const partAt = (parts: readonly BarPart[], tick: number): BarPart | undefined => parts.find((p) => tick < p.at + p.to - p.from) ?? parts[parts.length - 1];

/** Акорд, що звучить у тік рядка `tick`, а де не звучить жоден — уся тиша (крапки, `_`) до сусідніх акордів: блоком без назви. */
export function blockAt({ ticks, blocks, knots }: LineBars, tick: number): ChordBlock | null {
  const block = blocks.find((b) => tick >= b.from && tick < b.to);
  if (block || tick < 0 || tick >= ticks) return block ?? null;
  const from = Math.max(0, ...blocks.filter((b) => b.to <= tick).map((b) => b.to));
  const to = Math.min(ticks, ...blocks.filter((b) => b.from > tick).map((b) => b.from));
  const charsAt = (t: number) => knots.filter((k) => k.tick === t).map((k) => k.char);
  return { name: "", from, to, charFrom: Math.max(...charsAt(from)), charTo: Math.min(...charsAt(to)) };
}
