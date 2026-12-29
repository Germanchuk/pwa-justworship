/**
 * Набори ударних (`SONG-156`, ADR-0018) — єдине, чим різняться редактори
 * ударних: які удари є, як вони звуться і на якій лінії доріжки записані. Сітка
 * кроків, курсор, сітка чверті, програвання — спільні (`DrumGrid`, `BeatGrid`); звук
 * удару дає програвач за видом доріжки.
 */
import type { StaffKind } from "../../model";

/**
 * Удар набору: `line` — лінія доріжки (з 0), як записана в клітинці; `short` —
 * у полі сітки такту; `name` — у сітці чверті, `how` — підказкою: як його бити.
 */
export type Voice = { line: number; short: string; name: string; how?: string };
/** Набір: вид доріжки й удари — рядки сіток згори донизу. */
export type Kit = { kind: StaffKind; voices: readonly Voice[] };

/**
 * Кахон (Герман 2026-12-29): порядок — як у барабанів, від хета до бочки, а
 * лінії — як їх записано в піснях (`CAJON_ROWS`: B T H M U), тож він інший.
 */
export const CAJON_KIT: Kit = {
  kind: "cajon",
  voices: [
    { line: 2, short: "Х", name: "Хет", how: "пальцями по самому верху" },
    { line: 1, short: "Р", name: "Робочий", how: "сильно, верх по центру" },
    { line: 4, short: "Т1", name: "Том 1", how: "двома руками внизу, вищий" },
    { line: 3, short: "Т2", name: "Том 2", how: "двома руками внизу, нижчий" },
    { line: 0, short: "Б", name: "Бочка" },
  ],
};

/** Набір доріжки виду `kind`; таби — не ударні. */
export const kitOf = (kind: StaffKind): Kit | null => (kind === "cajon" ? CAJON_KIT : null);

/** Висота сітки чверті (`BeatGrid`), по 48 px на удар, — під неї й панель функцій (`SONG-143`). */
export const beatGridPx = (kit: Kit) => kit.voices.length * 48;
