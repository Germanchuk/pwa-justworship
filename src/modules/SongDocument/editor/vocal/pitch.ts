/** Висоти редактора вокалу: назви нот, їхні кольори й вікно висот, спільне для всіх тактів. */

const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

export const isBlackKey = (midi: number) => SHARPS[midi % 12].length > 1;
/** Назва ноти без октави — з бемолями, якщо з ними записані акорди пісні. */
export const noteName = (midi: number, flats: boolean) => (flats ? FLATS : SHARPS)[midi % 12];
export const usesFlats = (chords: readonly string[]) => chords.some((c) => /[A-H]b/.test(c));

/**
 * Колір ноти — веселка (Вова 2026-12-26): сім нот — сім кольорів, від червоної C
 * до фіолетової B, а півтон — проміжний між сусідами. Октава кольору не міняє.
 * Усі світлі: текст складу темний, а в Аркуші вони лягають на папір.
 */
const COLORS = ["#fc7a75", "#ff9267", "#ffa659", "#fcbf4d", "#f2dd5a", "#7bd77f", "#57d6c3", "#69d6ef", "#6abaf4", "#769ff6", "#998ef3", "#c684ec"];
/** Ноти ще не вибрали (`null`) — сірий. */
export const noteColor = (midi: number | null) => (midi === null ? "#d6d3d1" : COLORS[midi % 12]);

/** Клавіатура — від C2 до C6: від баса до сопрано. */
export const KEYS = { lo: 36, hi: 84 };
/** Найнижча й найвища нота, для яких у такті є місце. */
export type PitchWindow = { lo: number; hi: number };
/** Поки нот немає — вікно навколо октави, де співає більшість. */
const USUAL = [56, 65];

/**
 * Вікно висот — одне на пісню, щоб висота в усіх тактах читалась однаково: від
 * найнижчої до найвищої ноти з місцем над і під ними, не менше октави. Вигляд
 * вміщає більше рядків (`fit`) — вікно ширшає в обидва боки. Нижній край — кратний
 * трьом півтонам: рядки рушають з місця не від кожної нової ноти.
 */
export function pitchWindow(notes: readonly number[], fit = 0): PitchWindow {
  const sung = notes.length ? notes : USUAL;
  const lo = Math.max(KEYS.lo, Math.floor((Math.min(...sung) - 1) / 3) * 3);
  const hi = Math.min(KEYS.hi, Math.ceil((Math.max(...sung) + 1) / 3) * 3);
  const span = Math.min(Math.max(12, fit - 1), KEYS.hi - KEYS.lo);
  if (hi - lo >= span) return { lo, hi };
  const from = Math.max(KEYS.lo, Math.min(KEYS.hi - span, Math.round((lo + hi - span) / 6) * 3));
  return { lo: from, hi: from + span };
}

/** Скільки рядків у вікні: по одному на півтон. */
export const rowsOf = ({ lo, hi }: PitchWindow) => hi - lo + 1;
/** Нота вікна, найближча до `midi`. */
export const inWindow = (midi: number, { lo, hi }: PitchWindow) => Math.max(lo, Math.min(hi, midi));
