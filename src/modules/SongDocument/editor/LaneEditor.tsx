/**
 * Редактор доріжки (`SONG-136`): яку — з вибору в «⋯» → «Редактор» (не вибрано
 * чи її прибрали — першу того ж виду), а вигляд — за її видом: таби й кахон на
 * нотному стані (`StaffSong`), вокал — складами на висоті нот (`VocalSong`).
 */
import type { Song } from "../model";
import { StaffSong } from "./staff/StaffSong";
import { editedLane } from "./staff/shared";
import { useDocVersion } from "./useLinesDoc";
import { useChosenLane } from "./useSongFormat";
import { VocalSong } from "./vocal/VocalSong";

export function LaneEditor({ song }: { song: Song }) {
  useDocVersion(song.doc);
  const { lane, kind } = editedLane(song.doc, useChosenLane());
  // Інший голос — інший редактор: курсор і звук не переносяться.
  if (kind === "vocal") return <VocalSong key={lane?.id} song={song} lane={lane} />;
  return <StaffSong song={song} lane={lane} kind={kind} />;
}
