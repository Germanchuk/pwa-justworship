/**
 * Набори (`SONG-156`, `SONG-209`, ADR-0018, ADR-0047) — чим різняться редактори
 * сіткою кроків: що в них грають, як воно зветься і на якій лінії доріжки
 * записане. Сітка кроків, курсор, сітка чверті, програвання — спільні
 * (`StepGrid`, `BeatGrid`); звук дає програвач за видом доріжки.
 */
import { GUITAR_ROWS, isStroke, type StaffKind } from "../../model";
import type { GuitarStroke } from "../../playback/timeline";

/**
 * Удар набору чи струна гітари: `line` — лінія доріжки (з 0), як записана в
 * клітинці; `short` — у полі сітки такту; `name` — у сітці чверті, `how` —
 * підказкою: як його бити.
 */
export type Voice = { line: number; short: string; name: string; how?: string };
/** Удар гітари по всіх струнах — знак на всю висоту сітки. */
export type Stroke = Omit<Voice, "short"> & { stroke: GuitarStroke };
/** Набір: вид доріжки, рядки сітки згори донизу (`voices`) і, у гітари, удари по всіх рядках одразу (`strokes`). */
export type Kit = { kind: StaffKind; voices: readonly Voice[]; strokes?: readonly Stroke[] };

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

/** Гітара (Герман 2026-12-30): шість струн, тонка згори, як у табах, і три удари правиці. */
export const GUITAR_KIT: Kit = {
  kind: "guitar",
  voices: GUITAR_ROWS.flatMap((short, line) => (isStroke(line) ? [] : [{ line, short, name: `${short} струна` }])),
  strokes: [
    { line: 6, stroke: "down", name: "↓ Вниз", how: "по всіх струнах акорду, від товстої" },
    { line: 7, stroke: "up", name: "↑ Вгору", how: "легше, по тонких струнах" },
    { line: 8, stroke: "mute", name: "✕ Глухо", how: "по приглушених долонею струнах" },
  ],
};

/** Набір доріжки виду `kind`; у табів його немає — вони на нотному стані. */
export const kitOf = (kind: StaffKind): Kit | null => (kind === "cajon" ? CAJON_KIT : kind === "guitar" ? GUITAR_KIT : null);
