/** Примітки для показу: над яким рядком картка, що зараз позначено, чи видно, де вона в часі. */
import { cellSlotsOf, layout, rowOfText, textLines, textSlotsOf } from "../read";
import type { LaneType, Line, Song } from "../song";
import { Audience, canSee, isPublic, isTimeRange, laneOfText, NoteRecord, notesOf, resolveRange, TextAt, type TextNote } from "./marks";
import { placeNote, type Span, type TextEnds, type TextPiece } from "./time";

/** Шматок позначки: рядок тексту й символи — і де він у пісні (рядок, доріжка). */
export type NotePiece = TextPiece & { line: number; lane: "words" | "chords" };

export type NoteView = {
  note: NoteRecord;
  lane: LaneType;
  /** Маркер, у якому лежить запис. */
  holder: Line;
  /** Рядок, над яким картка: де позначене зараз (його перший рядок), а якщо воно зникло — де лежить запис. */
  line: number;
  /** Позначене в першому рядку (у клітинковій доріжці — тіки). */
  at: TextAt | null;
  /** Примітка до тексту пісні: позначене по рядках (крізь рядки — кілька шматків), з рядком пісні й доріжкою кожного. */
  pieces: NotePiece[];
  /** Примітка до тексту пісні: де вона в часі — на доріжках адресатів у смузі (ADR-0022). */
  span: Span | null;
  /** Примітка до тексту пісні: межі позначки в тексті — те, що виділяє «Змінити область». */
  ends: TextEnds | null;
  status: "visible" | "hidden" | "lost";
};

/**
 * Усі записи приміток пісні: маркер запису, рядок пісні, де він лежить
 * (−1 — маркер не головний, клітинки його не видно), слот, запис. Примітки
 * давнього слота акордів (до ADR-0013) не читаються — їх переносить скрипт;
 * давні публічні коментарі — теж (ADR-0022).
 */
function records(song: Song) {
  const rows = layout(song);
  return textLines(song).flatMap((t, tl) => {
    const head = rows.findIndex((r) => r.line === t.line);
    const owner = head >= 0 ? head : rowOfText(song, tl);
    return [...textSlotsOf(t.line).filter((id) => id !== "chords"), ...cellSlotsOf(t.line), "words"].flatMap((slot) =>
      Array.from(notesOf(t.line, slot)?.values() ?? [])
        .filter((note) => !isPublic(note))
        .map((note) => ({ holder: t.line, owner: slot === "words" ? owner : head, slot, note })),
    );
  });
}

/**
 * Примітки пісні, які бачить `audience` (`marks.ts`), з поточними позначками. Схована —
 * коли схована її доріжка; втрачена — коли зникло все позначене. `null` — усі
 * записи, чиї б не були: правка показує їх сірими якорями (`NOTE-15`).
 */
export function resolveNotes(song: Song, audience: Audience | null, isShown: (line: number, lane: LaneType) => boolean): NoteView[] {
  const lines = layout(song);
  return records(song).flatMap(({ holder, owner, slot, note }): NoteView[] => {
    if (audience && !canSee(note, audience)) return [];
    if (slot === "words" && !isTimeRange(note)) {
      // До тексту пісні — і в часі (ADR-0022).
      const place = placeNote(song, note as TextNote, lines, isShown);
      const pieces = (place?.pieces ?? []).map((p): NotePiece => ({ ...p, ...laneOfText(song, p.tl) }));
      // Картка — над рядком позначки, де вона починається (`NOTE-51`): показ підсвічує й сусідній рядок тексту,
      // але картка, місце й схованість — за самою позначкою; без шматка там — перші слова.
      const head = pieces.find((p) => p.tl === place?.ends?.a.line) ?? pieces.find((p) => p.lane === "words") ?? pieces[0];
      const at = head ? { line: head.line, from: head.from, to: head.to } : null;
      const lane = head?.lane ?? "words";
      const line = at?.line ?? Math.max(owner, 0);
      const status = !at ? "lost" : isShown(line, lane) ? "visible" : "hidden";
      return [{ note, lane, holder, line, at, pieces, span: place?.span ?? null, ends: place?.ends ?? null, status }];
    }
    const found = resolveRange(song, lines, owner, note, isTimeRange(note) ? undefined : slot);
    const lane = found?.lane ?? slot;
    const at = found && { line: found.line, from: found.from, to: found.to };
    const line = at?.line ?? Math.max(owner, 0);
    const status = !at ? "lost" : isShown(line, lane) ? "visible" : "hidden";
    return [{ note, lane, holder, line, at, pieces: [], span: null, ends: null, status }];
  });
}

/**
 * Примітки на доріжках учасників у смузі (ADR-0022): усі примітки до тексту
 * пісні, хоч би чиїми очима дивились, що мають місце в часі. Примітка — на
 * доріжці кожного свого адресата.
 */
export const laneNotes = (song: Song): NoteView[] => resolveNotes(song, null, () => true).filter((n) => n.span && n.status !== "lost");

/**
 * Числа біля імен у виборі «чиїми очима» (`NOTE-45`): скільки позначок буде
 * видно, якщо до `audience` додати `nick` (для вже відміченого — те, що на
 * екрані), і скільки в нього особисто. Публічні не рахуються.
 */
export function noteCounts(song: Song, audience: Audience, nick: string): { together: number; own: number } {
  const addressed = records(song).map((r) => r.note);
  const together = audience.includes(nick) ? audience : [...audience, nick];
  return {
    together: addressed.filter((n) => canSee(n, together)).length,
    own: addressed.filter((n) => canSee(n, [nick])).length,
  };
}
