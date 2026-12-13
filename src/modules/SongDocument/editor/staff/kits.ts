/**
 * Набори ударних (`SONG-156`, ADR-0018) — єдине, чим різняться редактори
 * ударних: які удари є, як вони звуться і на якій лінії доріжки записані. Сітка
 * кроків, курсор, пади, програвання — спільні (`DrumGrid`, `DrumPads`); звук
 * удару дає програвач за видом доріжки.
 */
import type { StaffKind } from "../../model";

/** Удар набору: `line` — лінія доріжки (з 0), як записана в клітинці; `letter` — як у смузі; `name` — на паді. */
export type Voice = { line: number; letter: string; name: string };
/** Набір: вид доріжки й удари — рядки сітки згори донизу, як рядки доріжки в смузі. */
export type Kit = { kind: StaffKind; voices: readonly Voice[] };

/** Кахон: лінії доріжки B T H M (`CAJON_ROWS`), у тому ж порядку, що в смузі. */
export const CAJON_KIT: Kit = {
  kind: "cajon",
  voices: [
    { line: 0, letter: "B", name: "Бас" },
    { line: 1, letter: "T", name: "Тон" },
    { line: 2, letter: "H", name: "Хет" },
    { line: 3, letter: "M", name: "Том" },
  ],
};

/** Набір доріжки виду `kind`; таби — не ударні. */
export const kitOf = (kind: StaffKind): Kit | null => (kind === "cajon" ? CAJON_KIT : null);

/** Пади на клавіатурі (`DrumPads`): до чотирьох ударів — по два в ряд, більше — по три. */
export const padsPerRow = (kit: Kit) => (kit.voices.length <= 4 ? 2 : 3);
/** Висота падів — під неї й панель функцій (`SONG-143`): тривалостей в ударних немає, пади займають і їхнє місце. */
export const drumPadsPx = (kit: Kit) => Math.ceil(kit.voices.length / padsPerRow(kit)) * 76;
