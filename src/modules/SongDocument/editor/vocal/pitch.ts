/** Висоти редактора вокалу: назви нот і вікно висот, спільне для всіх тактів. */

const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

export const isBlackKey = (midi: number) => SHARPS[midi % 12].length > 1;
/** Назва ноти без октави — з бемолями, якщо з ними записані акорди пісні. */
export const noteName = (midi: number, flats: boolean) => (flats ? FLATS : SHARPS)[midi % 12];
export const usesFlats = (chords: readonly string[]) => chords.some((c) => /[A-H]b/.test(c));

/** Клавіатура — від C2 до C6: від баса до сопрано. */
export const KEYS = { lo: 36, hi: 84 };
/** Коли нот ще немає: октава, де співає більшість. */
const EMPTY = { lo: 55, hi: 67 };

/**
 * Вікно висот — одне на пісню, щоб висота в усіх тактах читалась однаково: від
 * найнижчої до найвищої ноти, не менше октави. Краї — кратні шести півтонам:
 * нова нота за краєм перемальовує всю пісню, тож хай це буде рідко.
 */
export function pitchWindow(notes: readonly number[]): { lo: number; hi: number } {
  if (!notes.length) return EMPTY;
  const lo = Math.floor(Math.min(...notes) / 6) * 6;
  const hi = Math.ceil(Math.max(...notes) / 6) * 6;
  return { lo, hi: Math.max(hi, lo + 12) };
}
