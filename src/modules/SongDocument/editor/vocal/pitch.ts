/** Висоти редактора вокалу: назви нот, вікно висот, спільне для всіх тактів, і де в ньому стоїть нота. */

const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

export const isBlackKey = (midi: number) => SHARPS[midi % 12].length > 1;
/** Назва ноти без октави — з бемолями, якщо з ними записані акорди пісні. */
export const noteName = (midi: number, flats: boolean) => (flats ? FLATS : SHARPS)[midi % 12];
export const usesFlats = (chords: readonly string[]) => chords.some((c) => /[A-H]b/.test(c));

/** Клавіатура — від C2 до C6: від баса до сопрано. */
export const KEYS = { lo: 36, hi: 84 };
/** Найнижча й найвища нота, для яких у такті є місце. */
export type PitchWindow = { lo: number; hi: number };
/** Коли нот ще немає: октава, де співає більшість. */
const EMPTY: PitchWindow = { lo: 55, hi: 67 };

/**
 * Вікно висот — одне на пісню, щоб висота в усіх тактах читалась однаково: від
 * найнижчої до найвищої ноти, не менше октави. Краї — кратні шести півтонам:
 * нова нота за краєм перемальовує всю пісню, тож хай це буде рідко.
 */
export function pitchWindow(notes: readonly number[]): PitchWindow {
  if (!notes.length) return EMPTY;
  const lo = Math.floor(Math.min(...notes) / 6) * 6;
  const hi = Math.ceil(Math.max(...notes) / 6) * 6;
  return { lo, hi: Math.max(hi, lo + 12) };
}

/** Півтон і блок складу на екрані, px. */
const SEMITONE = 6;
export const BLOCK = 17;
/** Висота вікна, px. */
export const fieldOf = ({ lo, hi }: PitchWindow) => (hi - lo) * SEMITONE + BLOCK;
/** Верх блоку з нотою `midi` від верху вікна, px; без ноти — під вікном, у сірому ряду. */
export const topOf = (midi: number | null, range: PitchWindow) => (midi === null ? fieldOf(range) + 3 : (range.hi - midi) * SEMITONE);
/** Яка нота стоїть на `top` — навпаки до `topOf`; далі за край клавіатури — крайня. */
export const midiAt = (top: number, { hi }: PitchWindow) => Math.max(KEYS.lo, Math.min(KEYS.hi, hi - Math.round(top / SEMITONE)));
