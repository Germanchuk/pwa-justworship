/** Модель пісні — що з неї бачать місток (`bridge`) і застосунок. Почни читати з `song.ts`. */
export * from "./song";
export * from "./lanes";
export * from "./cells";
export * from "./staff";
export * from "./sung";
export * from "./sungTime";
export * from "./vocal";
export * from "./vocalClip";
export * from "./bars";
export * from "./read";
export { rowBefore } from "./rowBreak";
export * from "./write";
export * from "./meta";
export * from "./personal";
export * from "./dynamics";
export * from "./planLanes";
export * from "./rules/slash";
export * from "./rules/enter";
export * from "./rules/merge";
export * from "./rules/deleteRange";
export * from "./rules/paste";
export {
  addNote,
  addNoteText,
  ALL,
  canSee,
  findNote,
  isTimeRange,
  laneOfText,
  moveNoteText,
  moveNoteTo,
  noteRange,
  notesOf,
  othersSeeing,
  removeNote,
  STRIKE,
  textOfLane,
  updateNote,
} from "./notes/marks";
export type { Audience, NoteFields, NoteRange, NoteRecord, TextAt } from "./notes/marks";
export { addNoteSpan, piecesOfSpan, placeNote, setNoteSpan } from "./notes/time";
export type { Span, TextPiece } from "./notes/time";
export { laneNotes, noteCounts, resolveNotes } from "./notes/show";
export type { NotePiece, NoteView } from "./notes/show";
export * from "./upgrade";
export * from "./history";
