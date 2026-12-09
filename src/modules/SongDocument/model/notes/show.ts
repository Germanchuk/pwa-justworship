/** Примітки для показу: над яким рядком картка, що зараз позначено, чи видно. */
import { cellSlotsOf, layout, rowOfText, textLines, textSlotsOf } from "../read";
import type { LaneType, Line, Song } from "../song";
import { ALL, Audience, canSee, isTimeRange, NoteRecord, notesOf, resolveRange, TextAt } from "./marks";

export type NoteView = {
  note: NoteRecord;
  lane: LaneType;
  /** Маркер, у якому лежить запис. */
  holder: Line;
  /** Рядок, над яким картка: де позначене зараз, а якщо воно зникло — де лежить запис. */
  line: number;
  at: TextAt | null;
  status: "visible" | "hidden" | "lost";
  /** Чужа — `audience` її не бачить; показується лише сірою підсвіткою в правці (`NOTE-15`). */
  foreign?: true;
};

/**
 * Усі записи приміток пісні: маркер запису, рядок пісні, де він лежить
 * (−1 — маркер не головний, клітинки його не видно), слот, запис. Примітки
 * давнього слота акордів (до ADR-0013) не читаються — їх переносить скрипт.
 */
function records(song: Song) {
  const rows = layout(song);
  return textLines(song).flatMap((t, tl) => {
    const head = rows.findIndex((r) => r.line === t.line);
    const owner = head >= 0 ? head : rowOfText(song, tl);
    return [...textSlotsOf(t.line).filter((id) => id !== "chords"), ...cellSlotsOf(t.line), "words"].flatMap((slot) =>
      Array.from(notesOf(t.line, slot)?.values() ?? []).map((note) => ({ holder: t.line, owner: slot === "words" ? owner : head, slot, note })),
    );
  });
}

/**
 * Примітки пісні, які бачить `audience` (`marks.ts`), з поточними позначками. Схована —
 * коли схована її доріжка; втрачена — коли зникло все позначене. `others` — ще й
 * решту, позначених `foreign`.
 */
export function resolveNotes(
  song: Song,
  audience: Audience,
  isShown: (line: number, lane: LaneType) => boolean,
  { others = false } = {},
): NoteView[] {
  const lines = layout(song);
  return records(song).flatMap(({ holder, owner, slot, note }): NoteView[] => {
    const seen = canSee(note, audience);
    if (!seen && !others) return [];
    const found = resolveRange(song, lines, owner, note, isTimeRange(note) ? undefined : slot);
    const lane = found?.lane ?? slot;
    const at = found && { line: found.line, from: found.from, to: found.to };
    const line = at?.line ?? Math.max(owner, 0);
    const status = !at ? "lost" : isShown(line, lane) ? "visible" : "hidden";
    return [{ note, lane, holder, line, at, status, ...(seen ? {} : { foreign: true as const }) }];
  });
}

/**
 * Числа біля імен у виборі «чиїми очима» (`NOTE-45`): скільки позначок буде
 * видно, якщо до `audience` додати `nick` (для вже відміченого — те, що на
 * екрані), і скільки в нього особисто. Публічні не рахуються.
 */
export function noteCounts(song: Song, audience: Audience, nick: string): { together: number; own: number } {
  const addressed = records(song)
    .map((r) => r.note)
    .filter((n) => !n.visibleFor.includes(ALL));
  const together = audience.includes(nick) ? audience : [...audience, nick];
  return {
    together: addressed.filter((n) => canSee(n, together)).length,
    own: addressed.filter((n) => canSee(n, [nick])).length,
  };
}
