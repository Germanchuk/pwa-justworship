/**
 * Такти рядка акордів — звідки рядок пісні бере довжину (`SONG-93`,
 * `SONG-131`, Герман 2026-12-10). Розбирає той самий лексер, що й звучання
 * тактів (`analyzeBars`, синтаксис `SONG-29`–`SONG-46`): такт — лише між двома
 * рисками й триває свій розмір; акорди поза тактами тривалості не мають.
 * Рядок без жодного такту — нульової довжини: часу не займає (у смузі — мертва
 * зона, `SONG-133`).
 *
 * Що займає час, те й яскраве (`SONG-132`): такти між рисками, крім `!` і
 * хвоста після нього (`SONG-46`) та тактів, де нічого не звучить (`SONG-45`).
 */
import { analyzeBars } from "#modules/SingleSong/services/songChords/chordLineToProgressionMapWithKeys";
import { SILENCE_MARK } from "#utils/chordSyntax";

/** Долей у такті — чисельник розміру (`4/4` → 4, `6/8` → 6). */
const pulsesPerBar = (timeSignature: string) => {
  const n = Number(timeSignature.split("/")[0]);
  return n > 0 ? n : 4;
};

/** Такти рядка, що займають час: між двома рисками, і щось у них звучить. */
function timedBars(chords: string, timeSignature: string) {
  if (!chords.includes("|")) return [];
  return analyzeBars(chords, pulsesPerBar(timeSignature)).filter((bar) => bar.closed && bar.length > 0);
}

/** Тривалість рядка акордів у долях (одиницях знаменника): сума його тактів між рисками. */
export const chordPulses = (chords: string, timeSignature: string): number =>
  timedBars(chords, timeSignature).reduce((sum, bar) => sum + bar.length, 0);

/**
 * Що в рядку акордів займає час — проміжки символів `[від, до)`: такт від
 * відкривальної риски до закривальної, а вкорочений `!` — до останнього
 * слота, що звучить. Решта рядка — акорди без тривалості, бліді (`SONG-132`).
 * Від розміру не залежить: такт або звучить, або ні.
 */
export const timedSpans = (chords: string): [number, number][] =>
  timedBars(chords, "4/4").map((bar) => [bar.charStart, bar.marked ? bar.tokens[bar.tokens.length - 1].charEnd : bar.charEnd]);

/**
 * Акорд блоком у часі (смуга, Герман 2026-12-18): `from`–`to` — долі від
 * початку рядка, `charFrom`–`charTo` — акорд із крапками, що його тягнуть, у
 * тексті рядка (туди лягають позначки приміток).
 */
export type ChordBlock = { name: string; from: number; to: number; charFrom: number; charTo: number };

/**
 * Акорди рядка блоками: акорд разом із крапками після нього — від свого слота
 * до кінця останньої крапки (`SONG-30`). Лише такти, що займають час
 * (`SONG-131`); тиша `_` і крапки на початку такту блоку не дають (`SONG-34`,
 * `SONG-35`); акорд через риску не тягнеться — у кожному такті свій блок.
 */
export function chordBlocks(chords: string, timeSignature: string): ChordBlock[] {
  const out: ChordBlock[] = [];
  let at = 0;
  for (const bar of timedBars(chords, timeSignature)) {
    let open: ChordBlock | null = null;
    bar.tokens.forEach((tk, i) => {
      const to = at + (i + 1) * bar.slotSize;
      if (tk.token === ".") {
        if (open) Object.assign(open, { to, charTo: tk.charEnd });
        return;
      }
      open = tk.token === SILENCE_MARK ? null : { name: tk.token, from: to - bar.slotSize, to, charFrom: tk.charStart, charTo: tk.charEnd };
      if (open) out.push(open);
    });
    at += bar.length;
  }
  return out;
}
